import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import type { CashTxDto, FinancePageQuery, RegisterDto, SessionCloseDto, SessionOpenDto } from './finance.dto';
import type { Access } from './finance.policy';
import { allowedBranches, assertBranch, isManager } from './finance.policy';
import { FinanceRepository, audit, dec, idempotent, meta, money, rangeBounds } from './finance.repository';
import { cashierNames, toCsv } from './payments.service';

const SESSION_STATUSES = ['OPEN', 'CLOSED'] as const;
const { ROUND_HALF_UP } = Decimal;

/**
 * Branch cash registers and their sessions. One OPEN session per register is enforced by a
 * partial unique index; closing requires Managers (staff never close registers), computes
 * expected = opening + inflows − outflows, and demands a note whenever counted ≠ expected.
 * Closed sessions are immutable: corrections are new ADJUSTMENT transactions.
 */
@Injectable()
export class RegistersService {
  constructor(protected readonly repo: FinanceRepository) {}

  private presentSession(r: {
    id: string; cafeId: string; registerId: string; branchId: string; openedBy: string; openedAt: Date;
    openingBalance: Decimal; status: string; closedBy: string | null; closedAt: Date | null;
    expectedClosing: Decimal | null; countedClosing: Decimal | null; discrepancy: Decimal | null;
    closeNote: string; createdAt: Date;
    register?: { name: string; code: string } | null; branch?: { name: string } | null;
    _count?: { transactions: number };
    openedByName?: string | null;
  }) {
    return {
      id: r.id,
      registerId: r.registerId,
      registerName: r.register?.name ?? null,
      registerCode: r.register?.code ?? '',
      branchId: r.branchId,
      branchName: r.branch?.name ?? null,
      openedBy: r.openedBy,
      openedByName: r.openedByName ?? null,
      openedAt: r.openedAt.toISOString(),
      openingBalance: dec(r.openingBalance).toFixed(2),
      status: r.status,
      closedBy: r.closedBy,
      closedAt: r.closedAt?.toISOString() ?? null,
      expectedClosing: r.expectedClosing ? dec(r.expectedClosing).toFixed(2) : null,
      countedClosing: r.countedClosing ? dec(r.countedClosing).toFixed(2) : null,
      discrepancy: r.discrepancy ? dec(r.discrepancy).toFixed(2) : null,
      closeNote: r.closeNote,
      transactions: r._count?.transactions ?? 0,
    };
  }

  private sessionInclude = {
    register: { select: { name: true, code: true } },
    branch: { select: { name: true } },
    _count: { select: { transactions: true } },
  } as const;

  // ---------- registers ----------

  async listRegisters(access: Access) {
    return this.repo.tx(async (tx) => {
      const branches = await allowedBranches(tx, access);
      const ids = branches.map((b) => b.id);
      const rows = await tx.cashRegister.findMany({
        where: { cafeId: access.cafeId, branchId: { in: ids } },
        include: {
          branch: { select: { name: true } },
          sessions: { where: { status: 'OPEN' }, select: { id: true, openedAt: true, openingBalance: true, openedBy: true } },
        },
        orderBy: [{ branchId: 'asc' }, { name: 'asc' }],
      });
      const branchNames = new Map(branches.map((b) => [b.id, b.name]));
      return {
        data: rows.map((r) => ({
          id: r.id,
          name: r.name,
          code: r.code,
          isActive: r.isActive,
          branchId: r.branchId,
          branchName: branchNames.get(r.branchId) ?? r.branch?.name ?? null,
          openSession: r.sessions[0]
            ? { id: r.sessions[0].id, openedAt: r.sessions[0].openedAt.toISOString(), openingBalance: dec(r.sessions[0].openingBalance).toFixed(2) }
            : null,
        })),
        meta: meta(1, rows.length || 1, rows.length),
      };
    });
  }

  /** Managers create registers. Name is unique per branch (P2002 → REGISTER_EXISTS). */
  async createRegister(access: Access, dto: RegisterDto) {
    const row = await this.repo.tx(async (tx) => {
      await assertBranch(tx, access, dto.branchId);
      try {
        return await tx.cashRegister.create({
          data: { cafeId: access.cafeId, branchId: dto.branchId, name: dto.name, code: dto.code, isActive: dto.isActive },
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          throw new ConflictException('REGISTER_EXISTS');
        }
        throw e;
      }
    });
    await audit(this.repo.db, {
      cafeId: access.cafeId,
      branchId: dto.branchId,
      actorId: access.userId,
      action: 'register.create',
      entityType: 'CashRegister',
      entityId: row.id,
      after: { name: dto.name, code: dto.code, isActive: dto.isActive },
    });
    return this.register(access, row.id);
  }

  async updateRegister(access: Access, id: string, dto: RegisterDto) {
    const before = await this.repo.db.cashRegister.findFirst({ where: { id, cafeId: access.cafeId } });
    if (!before) throw new NotFoundException('REGISTER_NOT_FOUND');
    const branch = await assertBranch(this.repo.db, access, dto.branchId);
    if (branch.id !== before.branchId) {
      const open = await this.repo.db.registerSession.findFirst({
        where: { registerId: id, cafeId: access.cafeId, status: 'OPEN' },
        select: { id: true },
      });
      if (open) throw new ConflictException('REGISTER_OPEN_SESSION');
    }
    if (!dto.isActive) {
      const open = await this.repo.db.registerSession.findFirst({
        where: { registerId: id, cafeId: access.cafeId, status: 'OPEN' },
        select: { id: true },
      });
      if (open) throw new ConflictException('REGISTER_OPEN_SESSION');
    }
    try {
      await this.repo.db.cashRegister.update({
        where: { id },
        data: { name: dto.name, code: dto.code, isActive: dto.isActive, branchId: dto.branchId },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('REGISTER_EXISTS');
      }
      throw e;
    }
    await audit(this.repo.db, {
      cafeId: access.cafeId,
      branchId: before.branchId,
      actorId: access.userId,
      action: 'register.update',
      entityType: 'CashRegister',
      entityId: id,
      before: { name: before.name, code: before.code, isActive: before.isActive },
      after: { name: dto.name, code: dto.code, isActive: dto.isActive },
    });
    return this.register(access, id);
  }

  async register(access: Access, id: string) {
    const row = await this.repo.db.cashRegister.findFirst({
      where: { id, cafeId: access.cafeId },
      include: { branch: { select: { name: true } }, sessions: { where: { status: 'OPEN' }, select: { id: true } } },
    });
    if (!row) throw new NotFoundException('REGISTER_NOT_FOUND');
    await assertBranch(this.repo.db, access, row.branchId);
    return {
      id: row.id,
      name: row.name,
      code: row.code,
      isActive: row.isActive,
      branchId: row.branchId,
      branchName: row.branch?.name ?? null,
      openSessionId: row.sessions[0]?.id ?? null,
    };
  }

  // ---------- sessions ----------

  /** Finance staff open a session on an active register of an allowed branch. */
  async openSession(access: Access, registerId: string, dto: SessionOpenDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, { ...dto, registerId }, 'session.open', async () => {
        const register = await tx.cashRegister.findFirst({ where: { id: registerId, cafeId: access.cafeId } });
        if (!register) throw new NotFoundException('REGISTER_NOT_FOUND');
        await assertBranch(tx, access, register.branchId);
        if (!register.isActive) throw new ConflictException('REGISTER_INACTIVE');
        const opening = money(dto.openingBalance);
        if (opening.lt(0)) throw new BadRequestException('AMOUNT_INVALID');
        try {
          const session = await tx.registerSession.create({
            data: {
              cafeId: access.cafeId,
              registerId: register.id,
              branchId: register.branchId,
              openedBy: access.userId,
              openingBalance: opening.toFixed(2),
            },
          });
          await audit(tx, {
            cafeId: access.cafeId,
            branchId: register.branchId,
            actorId: access.userId,
            action: 'session.open',
            entityType: 'RegisterSession',
            entityId: session.id,
            after: { registerId: register.id, openingBalance: opening.toFixed(2) },
            requestId: dto.requestId,
          });
          return session.id;
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
            throw new ConflictException('SESSION_EXISTS');
          }
          throw e;
        }
      }),
    );
    return { ...(await this.session(access, result.id)), replay: result.replay };
  }

  /**
   * Close the open session: expected = opening + inflows − outflows, discrepancy = counted −
   * expected. A discrepancy requires a note; the session row then becomes immutable.
   */
  async closeSession(access: Access, sessionId: string, dto: SessionCloseDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, { ...dto, sessionId }, 'session.close', async () => {
        const rows = await tx.$queryRaw<
          { id: string; cafeId: string; registerId: string; branchId: string; openedBy: string; openingBalance: Decimal; status: string }[]
        >`
          SELECT id, "cafeId", "registerId", "branchId", "openedBy", "openingBalance", status FROM "RegisterSession"
          WHERE "id" = ${sessionId} AND "cafeId" = ${access.cafeId} FOR UPDATE`;
        const session = rows[0];
        if (!session) throw new NotFoundException('SESSION_NOT_FOUND');
        if (session.status !== 'OPEN') throw new ConflictException('SESSION_NOT_OPEN');
        await assertBranch(tx, access, session.branchId);
        // Staff close their own register only; closing other people's sessions is a manager act.
        if (!isManager(access) && session.openedBy !== access.userId) {
          throw new ForbiddenException('SESSION_NOT_OWN');
        }

        const [inflow, outflow] = await Promise.all([
          tx.cashTransaction.aggregate({
            where: { sessionId: session.id, cafeId: access.cafeId, direction: 'INFLOW' },
            _sum: { amount: true },
          }),
          tx.cashTransaction.aggregate({
            where: { sessionId: session.id, cafeId: access.cafeId, direction: 'OUTFLOW' },
            _sum: { amount: true },
          }),
        ]);
        const expected = dec(session.openingBalance)
          .add(dec(inflow._sum.amount ?? 0))
          .sub(dec(outflow._sum.amount ?? 0))
          .toDecimalPlaces(2, ROUND_HALF_UP);
        const counted = money(dto.countedCash);
        const discrepancy = counted.sub(expected).toDecimalPlaces(2, ROUND_HALF_UP);
        const closeNote = dto.note ?? '';
        if (!discrepancy.isZero() && !closeNote.trim()) throw new BadRequestException('CLOSING_NOTE_REQUIRED');

        await tx.registerSession.update({
          where: { id: session.id },
          data: {
            status: 'CLOSED',
            closedBy: access.userId,
            closedAt: new Date(),
            expectedClosing: expected.toFixed(2),
            countedClosing: counted.toFixed(2),
            discrepancy: discrepancy.toFixed(2),
            closeNote,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: session.branchId,
          actorId: access.userId,
          action: 'session.close',
          entityType: 'RegisterSession',
          entityId: session.id,
          before: { status: 'OPEN', openingBalance: dec(session.openingBalance).toFixed(2) },
          after: {
            status: 'CLOSED',
            expectedClosing: expected.toFixed(2),
            countedClosing: counted.toFixed(2),
            discrepancy: discrepancy.toFixed(2),
            note: dto.note,
          },
          requestId: dto.requestId,
        });
        return session.id;
      }),
    );
    return { ...(await this.session(access, result.id)), replay: result.replay };
  }

  /**
   * Manual inflow/outflow/adjustment on an OPEN session. Staff may only post to sessions they
   * opened themselves (own register); managers may post to any session of an allowed branch.
   */
  async addTransaction(access: Access, sessionId: string, dto: CashTxDto) {
    if (dto.kind === 'ADJUSTMENT' && !dto.direction) throw new BadRequestException('DIRECTION_REQUIRED');
    const note = dto.note ?? '';
    if (dto.kind === 'ADJUSTMENT' && !note.trim()) throw new BadRequestException('NOTE_REQUIRED');
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, { ...dto, sessionId }, 'cash.transaction', async () => {
        const rows = await tx.$queryRaw<
          { id: string; registerId: string; branchId: string; openedBy: string; status: string }[]
        >`
          SELECT id, "registerId", "branchId", "openedBy", status FROM "RegisterSession"
          WHERE "id" = ${sessionId} AND "cafeId" = ${access.cafeId} FOR UPDATE`;
        const session = rows[0];
        if (!session) throw new NotFoundException('SESSION_NOT_FOUND');
        if (session.status !== 'OPEN') throw new ConflictException('SESSION_NOT_OPEN');
        await assertBranch(tx, access, session.branchId);
        if (!isManager(access) && session.openedBy !== access.userId) {
          throw new ForbiddenException('REGISTER_NOT_OWN');
        }
        const amount = money(dto.amount);
        if (amount.lte(0)) throw new BadRequestException('AMOUNT_INVALID');
        const direction =
          dto.kind === 'MANUAL_IN' ? 'INFLOW' : dto.kind === 'MANUAL_OUT' ? 'OUTFLOW' : (dto.direction as 'INFLOW' | 'OUTFLOW');
        const txRow = await tx.cashTransaction.create({
          data: {
            cafeId: access.cafeId,
            sessionId: session.id,
            registerId: session.registerId,
            branchId: session.branchId,
            direction,
            kind: dto.kind,
            amount: amount.toFixed(2),
            note,
            createdBy: access.userId,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: session.branchId,
          actorId: access.userId,
          action: 'cash.transaction',
          entityType: 'CashTransaction',
          entityId: txRow.id,
          after: { kind: dto.kind, direction, amount: amount.toFixed(2), note },
          requestId: dto.requestId,
        });
        return txRow.id;
      }),
    );
    const row = await this.repo.db.cashTransaction.findUnique({ where: { id: result.id } });
    if (!row) throw new NotFoundException();
    return this.presentTransaction(row, { replay: result.replay });
  }

  // ---------- listings ----------

  async sessions(access: Access, q: FinancePageQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      const branches = await allowedBranches(tx, access, q.branchId ? [q.branchId] : undefined);
      const branchIds = branches.map((b) => b.id);
      if (q.status && !SESSION_STATUSES.includes(q.status as never)) throw new BadRequestException('STATUS_INVALID');
      const range = q.dateFrom && q.dateTo ? rangeBounds(q.dateFrom, q.dateTo) : null;
      const where = {
        cafeId: access.cafeId,
        branchId: { in: branchIds },
        ...(q.registerId ? { registerId: q.registerId } : {}),
        ...(q.status ? { status: q.status as never } : {}),
        ...(range ? { openedAt: { gte: range.from, lt: range.to } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.registerSession.findMany({ where, include: this.sessionInclude, orderBy: { openedAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
        tx.registerSession.count({ where }),
      ]);
      const names = await cashierNames(tx, rows.flatMap((r) => [r.openedBy, r.closedBy].filter((x): x is string => !!x)));
      return {
        data: rows.map((r) => this.presentSession({ ...r, openedByName: names.get(r.openedBy) ?? null })),
        meta: meta(page, limit, total),
      };
    });
  }

  async session(access: Access, id: string) {
    const row = await this.repo.db.registerSession.findFirst({ where: { id, cafeId: access.cafeId }, include: this.sessionInclude });
    if (!row) throw new NotFoundException('SESSION_NOT_FOUND');
    await assertBranch(this.repo.db, access, row.branchId);
    const names = await cashierNames(this.repo.db, [row.openedBy, ...(row.closedBy ? [row.closedBy] : [])]);
    return this.presentSession({ ...row, openedByName: names.get(row.openedBy) ?? null });
  }

  /** Session detail including its full transaction history (ordered). */
  async sessionDetail(access: Access, id: string) {
    const session = await this.session(access, id);
    const rows = await this.repo.db.cashTransaction.findMany({
      where: { cafeId: access.cafeId, sessionId: id },
      orderBy: { createdAt: 'asc' },
    });
    const names = await cashierNames(this.repo.db, rows.map((r) => r.createdBy));
    return { ...session, history: rows.map((r) => this.presentTransaction(r, { createdByName: names.get(r.createdBy) ?? null })) };
  }

  async transactions(access: Access, q: FinancePageQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      const branches = await allowedBranches(tx, access, q.branchId ? [q.branchId] : undefined);
      const branchIds = branches.map((b) => b.id);
      const range = q.dateFrom && q.dateTo ? rangeBounds(q.dateFrom, q.dateTo) : null;
      const where = {
        cafeId: access.cafeId,
        branchId: { in: branchIds },
        ...(q.registerId ? { sessionId: q.registerId } : {}),
        ...(q.status && ['INFLOW', 'OUTFLOW'].includes(q.status) ? { direction: q.status as 'INFLOW' | 'OUTFLOW' } : {}),
        ...(range ? { createdAt: { gte: range.from, lt: range.to } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.cashTransaction.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
        tx.cashTransaction.count({ where }),
      ]);
      const names = await cashierNames(tx, rows.map((r) => r.createdBy));
      return {
        data: rows.map((r) => this.presentTransaction(r, { createdByName: names.get(r.createdBy) ?? null })),
        meta: meta(page, limit, total),
      };
    });
  }

  async transactionsExportCsv(access: Access, q: FinancePageQuery): Promise<string> {
    const res = await this.transactions(access, { ...q, page: 1, limit: 10000 });
    const header = ['id', 'sessionId', 'registerId', 'branchId', 'direction', 'kind', 'amount', 'note', 'createdBy', 'createdAt'];
    const rows = res.data.map((r) => [r.id, r.sessionId, r.registerId, r.branchId, r.direction, r.kind, r.amount, r.note, r.createdBy, r.createdAt]);
    return toCsv(header, rows);
  }

  private presentTransaction(
    r: {
      id: string; sessionId: string; registerId: string; branchId: string; direction: string; kind: string;
      amount: Decimal; paymentId: string | null; expenseId: string | null; refundId: string | null;
      note: string; createdBy: string; createdAt: Date;
    },
    extra: { createdByName?: string; replay?: boolean } = {},
  ) {
    return {
      id: r.id,
      sessionId: r.sessionId,
      registerId: r.registerId,
      branchId: r.branchId,
      direction: r.direction,
      kind: r.kind,
      amount: dec(r.amount).toFixed(2),
      paymentId: r.paymentId,
      expenseId: r.expenseId,
      refundId: r.refundId,
      note: r.note,
      createdBy: r.createdBy,
      createdByName: extra.createdByName ?? null,
      createdAt: r.createdAt.toISOString(),
      ...(extra.replay !== undefined ? { replay: extra.replay } : {}),
    };
  }
}
