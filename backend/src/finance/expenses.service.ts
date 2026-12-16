import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Decimal } from '@prisma/client/runtime/library';

import type { ArchiveDto, ExpenseApproveDto, ExpenseDto, ExpenseRejectDto, FinancePageQuery, SettingsDto } from './finance.dto';
import type { Access } from './finance.policy';
import { allowedBranches, assertBranch, isManager } from './finance.policy';
import { FinanceRepository, audit, dayBounds, dec, idempotent, meta, money, rangeBounds, type Tx } from './finance.repository';
import { cashierNames, toCsv } from './payments.service';

/** Default configurable expense categories; a cafe may replace them in finance settings. */
export const DEFAULT_EXPENSE_CATEGORIES = [
  'RENT', 'UTILITIES', 'SALARIES', 'INGREDIENTS', 'EQUIPMENT', 'MAINTENANCE', 'MARKETING', 'TRANSPORT', 'TAX', 'OTHER',
];

const EXPENSE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

/**
 * Expenses: filed by finance staff, approved or rejected by Managers. A CASH expense posts an
 * OUTFLOW cash transaction at approval time against a still-open session. PENDING rows may be
 * edited (creator or manager); approved rows only leave through archive (never delete).
 */
@Injectable()
export class ExpensesService {
  constructor(protected readonly repo: FinanceRepository) {}

  private present(r: {
    id: string; branchId: string; sessionId: string | null; category: string; amount: Decimal;
    currency: string; expenseDate: Date; description: string; notes: string; receiptUrl: string; method: string;
    status: string; createdBy: string; approvedBy: string | null; approvedAt: Date | null; rejectReason: string;
    archivedAt: Date | null; createdAt: Date; updatedAt: Date;
    branch?: { name: string } | null; creator?: { name: string } | null; approver?: { name: string } | null;
  }) {
    return {
      id: r.id,
      branchId: r.branchId,
      branchName: r.branch?.name ?? null,
      sessionId: r.sessionId,
      category: r.category,
      amount: dec(r.amount).toFixed(2),
      currency: r.currency,
      expenseDate: r.expenseDate.toISOString(),
      description: r.description,
      notes: r.notes,
      receiptUrl: r.receiptUrl,
      method: r.method,
      status: r.status,
      createdBy: r.createdBy,
      createdByName: r.creator?.name ?? null,
      approvedBy: r.approvedBy,
      approvedByName: r.approver?.name ?? null,
      approvedAt: r.approvedAt?.toISOString() ?? null,
      rejectReason: r.rejectReason,
      archived: !!r.archivedAt,
      archivedAt: r.archivedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  /** Expense rows carry plain user ids; resolve display names via the User table. */
  private async presentRows<T extends { createdBy: string; approvedBy: string | null }>(tx: Tx, rows: T[]) {
    const ids = rows.flatMap((r) => [r.createdBy, r.approvedBy].filter((x): x is string => !!x));
    const names = await cashierNames(tx, ids);
    return rows.map((r) =>
      this.present({
        ...(r as unknown as Parameters<typeof this.present>[0]),
        creator: { name: names.get(r.createdBy) ?? '' },
        approver: r.approvedBy ? { name: names.get(r.approvedBy) ?? '' } : null,
      }),
    );
  }

  private include = {
    branch: { select: { name: true } },
  } as const;

  async categories(access: Access): Promise<string[]> {
    const settings = await this.repo.db.financeSettings.findUnique({ where: { cafeId: access.cafeId } });
    const configured = Array.isArray(settings?.expenseCategories) ? (settings!.expenseCategories as string[]) : [];
    return configured.length ? configured : [...DEFAULT_EXPENSE_CATEGORIES];
  }

  async getSettings(access: Access) {
    return { categories: await this.categories(access), updatedAt: (await this.repo.db.financeSettings.findUnique({ where: { cafeId: access.cafeId } }))?.updatedAt.toISOString() ?? null };
  }

  /** Managers replace the configurable expense-category list. */
  async updateSettings(access: Access, dto: SettingsDto) {
    const categories = dto.categories.map((c) => c.trim()).filter(Boolean);
    if (!categories.length) throw new BadRequestException('CATEGORIES_REQUIRED');
    const row = await this.repo.db.financeSettings.upsert({
      where: { cafeId: access.cafeId },
      create: { cafeId: access.cafeId, expenseCategories: categories },
      update: { expenseCategories: categories },
    });
    await audit(this.repo.db, {
      cafeId: access.cafeId,
      actorId: access.userId,
      action: 'finance.settings',
      entityType: 'FinanceSettings',
      entityId: access.cafeId,
      after: { categories },
    });
    return { categories: row.expenseCategories as string[], updatedAt: row.updatedAt.toISOString() };
  }

  async create(access: Access, dto: ExpenseDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, dto, 'expense', async () => {
        const branch = await assertBranch(tx, access, dto.branchId);
        const categories = await this.categories(access);
        if (!categories.includes(dto.category)) throw new BadRequestException('CATEGORY_UNKNOWN');
        const amount = money(dto.amount);
        if (amount.lte(0)) throw new BadRequestException('AMOUNT_INVALID');
        // CASH money must live on a register session from day one (outflow posts on approve).
        if (dto.method === 'CASH' && !dto.sessionId) throw new ConflictException('SESSION_REQUIRED');
        let sessionId: string | null = null;
        if (dto.sessionId) {
          const session = await tx.registerSession.findFirst({
            where: { id: dto.sessionId, cafeId: access.cafeId, status: 'OPEN', branchId: branch.id },
            select: { id: true },
          });
          if (!session) throw new ConflictException('SESSION_NOT_OPEN');
          sessionId = session.id;
        }
        const expense = await tx.expense.create({
          data: {
            cafeId: access.cafeId,
            branchId: branch.id,
            sessionId,
            category: dto.category,
            amount: amount.toFixed(2),
            currency: branch.currency,
            expenseDate: parseDate(dto.expenseDate),
            description: dto.description,
            notes: dto.notes ?? '',
            receiptUrl: dto.receiptUrl ?? '',
            method: dto.method,
            status: 'PENDING',
            createdBy: access.userId,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: branch.id,
          actorId: access.userId,
          action: 'expense.create',
          entityType: 'Expense',
          entityId: expense.id,
          after: { status: 'PENDING', amount: amount.toFixed(2), category: dto.category, currency: branch.currency },
          requestId: dto.requestId,
        });
        return expense.id;
      }),
    );
    return { ...(await this.get(access, result.id)), replay: result.replay };
  }

  /** Edit while PENDING: creator or any manager. */
  async update(access: Access, id: string, dto: ExpenseDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, { ...dto, expenseId: id }, 'expense.update', async () => {
        const expense = await tx.expense.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!expense) throw new NotFoundException('EXPENSE_NOT_FOUND');
        if (expense.status !== 'PENDING') throw new ConflictException('EXPENSE_NOT_PENDING');
        if (expense.createdBy !== access.userId && !isManager(access)) throw new ForbiddenException();
        const branch = await assertBranch(tx, access, dto.branchId);
        const categories = await this.categories(access);
        if (!categories.includes(dto.category)) throw new BadRequestException('CATEGORY_UNKNOWN');
        const amount = money(dto.amount);
        if (amount.lte(0)) throw new BadRequestException('AMOUNT_INVALID');
        // An edit may switch the method to CASH, but never invent a register session.
        if (dto.method === 'CASH' && !expense.sessionId) throw new ConflictException('SESSION_REQUIRED');
        await tx.expense.update({
          where: { id },
          data: {
            branchId: branch.id,
            category: dto.category,
            amount: amount.toFixed(2),
            currency: branch.currency,
            expenseDate: parseDate(dto.expenseDate),
            description: dto.description,
            notes: dto.notes ?? '',
            receiptUrl: dto.receiptUrl ?? '',
            method: dto.method,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: branch.id,
          actorId: access.userId,
          action: 'expense.update',
          entityType: 'Expense',
          entityId: id,
          before: { amount: dec(expense.amount).toFixed(2), category: expense.category, description: expense.description },
          after: { amount: amount.toFixed(2), category: dto.category, description: dto.description },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.get(access, result.id)), replay: result.replay };
  }

  /** Managers approve: CASH method posts the OUTFLOW against a still-open session. */
  async approve(access: Access, id: string, dto: ExpenseApproveDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, { ...dto, expenseId: id }, 'expense.approve', async () => {
        const expense = await tx.expense.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!expense) throw new NotFoundException('EXPENSE_NOT_FOUND');
        if (expense.status !== 'PENDING') throw new ConflictException('EXPENSE_STATUS');
        let sessionId: string | null = expense.sessionId;
        if (expense.method === 'CASH') {
          const wanted = dto.sessionId ?? expense.sessionId;
          if (!wanted) throw new ConflictException('SESSION_REQUIRED');
          const session = await tx.registerSession.findFirst({
            where: { id: wanted, cafeId: access.cafeId, status: 'OPEN', branchId: expense.branchId },
            select: { id: true, registerId: true, branchId: true },
          });
          if (!session) throw new ConflictException('SESSION_NOT_OPEN');
          sessionId = session.id;
          await tx.cashTransaction.create({
            data: {
              cafeId: access.cafeId,
              sessionId: session.id,
              registerId: session.registerId,
              branchId: expense.branchId,
              direction: 'OUTFLOW',
              kind: 'EXPENSE',
              amount: expense.amount.toFixed(2),
              expenseId: expense.id,
              note: expense.description,
              createdBy: access.userId,
            },
          });
        }
        await tx.expense.update({
          where: { id },
          data: { status: 'APPROVED', approvedBy: access.userId, approvedAt: new Date(), sessionId },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: expense.branchId,
          actorId: access.userId,
          action: 'expense.approve',
          entityType: 'Expense',
          entityId: id,
          before: { status: 'PENDING' },
          after: { status: 'APPROVED', amount: dec(expense.amount).toFixed(2), method: expense.method },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.get(access, result.id)), replay: result.replay };
  }

  async reject(access: Access, id: string, dto: ExpenseRejectDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, { ...dto, expenseId: id }, 'expense.reject', async () => {
        const expense = await tx.expense.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!expense) throw new NotFoundException('EXPENSE_NOT_FOUND');
        if (expense.status !== 'PENDING') throw new ConflictException('EXPENSE_STATUS');
        await tx.expense.update({ where: { id }, data: { status: 'REJECTED', rejectReason: dto.reason } });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: expense.branchId,
          actorId: access.userId,
          action: 'expense.reject',
          entityType: 'Expense',
          entityId: id,
          before: { status: 'PENDING' },
          after: { status: 'REJECTED', reason: dto.reason },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.get(access, result.id)), replay: result.replay };
  }

  /** Archive is a flag, not a delete: approved history stays queryable. */
  async archive(access: Access, id: string, dto: ArchiveDto) {
    const expense = await this.repo.db.expense.findFirst({ where: { id, cafeId: access.cafeId } });
    if (!expense) throw new NotFoundException('EXPENSE_NOT_FOUND');
    await assertBranch(this.repo.db, access, expense.branchId);
    if (expense.status === 'PENDING' && dto.archived) throw new ConflictException('EXPENSE_PENDING');
    await this.repo.db.expense.update({
      where: { id },
      data: { archivedAt: dto.archived ? new Date() : null },
    });
    await audit(this.repo.db, {
      cafeId: access.cafeId,
      branchId: expense.branchId,
      actorId: access.userId,
      action: dto.archived ? 'expense.archive' : 'expense.unarchive',
      entityType: 'Expense',
      entityId: id,
      before: { archived: !!expense.archivedAt },
      after: { archived: dto.archived },
    });
    return this.get(access, id);
  }

  async list(access: Access, q: FinancePageQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      const branches = await allowedBranches(tx, access, q.branchId ? [q.branchId] : undefined);
      const branchIds = branches.map((b) => b.id);
      if (q.status && !EXPENSE_STATUSES.includes(q.status as never)) throw new BadRequestException('STATUS_INVALID');
      const range = q.dateFrom && q.dateTo ? rangeBounds(q.dateFrom, q.dateTo) : null;
      const where = {
        cafeId: access.cafeId,
        branchId: { in: branchIds },
        ...(q.search === 'archived' ? { archivedAt: { not: null } } : {}),
        ...(q.category ? { category: q.category } : {}),
        ...(q.method && q.method !== 'all' ? { method: q.method as never } : {}),
        ...(q.status ? { status: q.status as never } : {}),
        ...(range ? { expenseDate: { gte: range.from, lt: range.to } } : {}),
        ...(q.search && q.search !== 'archived'
          ? {
              OR: [
                { description: { contains: q.search, mode: 'insensitive' as const } },
                { category: { contains: q.search, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.expense.findMany({ where, include: this.include, orderBy: { expenseDate: 'desc' }, skip: (page - 1) * limit, take: limit }),
        tx.expense.count({ where }),
      ]);
      return { data: await this.presentRows(tx, rows as never), meta: meta(page, limit, total) };
    });
  }

  async exportCsv(access: Access, q: FinancePageQuery): Promise<string> {
    const res = await this.list(access, { ...q, page: 1, limit: 10000 });
    const header = ['id', 'branch', 'category', 'amount', 'currency', 'date', 'description', 'method', 'status', 'createdBy', 'approvedBy', 'receiptUrl'];
    const rows = res.data.map((r) => [
      r.id, r.branchName ?? r.branchId, r.category, r.amount, r.currency, r.expenseDate.slice(0, 10),
      r.description, r.method, r.status, r.createdByName ?? r.createdBy, r.approvedByName ?? '', r.receiptUrl,
    ]);
    return toCsv(header, rows);
  }

  async get(access: Access, id: string) {
    const expense = await this.repo.db.expense.findFirst({ where: { id, cafeId: access.cafeId }, include: this.include });
    if (!expense) throw new NotFoundException('EXPENSE_NOT_FOUND');
    await assertBranch(this.repo.db, access, expense.branchId);
    const names = await cashierNames(this.repo.db, [expense.createdBy, ...(expense.approvedBy ? [expense.approvedBy] : [])]);
    return this.present({
      ...expense,
      creator: { name: names.get(expense.createdBy) ?? '' },
      approver: expense.approvedBy ? { name: names.get(expense.approvedBy) ?? '' } : null,
    });
  }

  /** Daily expense totals per category (used by reconciliation + reports). */
  async dayExpenses(tx: Tx, cafeId: string, branchIds: string[], day: string) {
    const { from, to } = dayBounds(day);
    return tx.expense.findMany({
      where: { cafeId, branchId: { in: branchIds }, status: 'APPROVED', expenseDate: { gte: from, lt: to } },
      select: { id: true, category: true, amount: true },
    });
  }
}

function parseDate(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const { from } = dayBounds(value);
    return from;
  }
  const d = new Date(value);
  if (isNaN(d.getTime())) throw new BadRequestException('DATE_INVALID');
  return d;
}
