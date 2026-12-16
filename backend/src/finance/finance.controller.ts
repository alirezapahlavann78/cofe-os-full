import type { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { Body, Controller, Get, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';

import { CurrentCafe, CurrentCafeMembership } from '../common/decorators/current-cafe.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';

import { ExpensesService } from './expenses.service';
import {
  ArchiveDto, CashTxDto, ExpenseApproveDto, ExpenseDto, ExpenseRejectDto, ExportQuery, FinancePageQuery,
  PaymentDto, ReconciliationDto, ReconciliationResolveDto, RefundApproveDto, RefundDto, RefundRejectDto,
  RegisterDto, ReportQuery, SessionCloseDto, SessionOpenDto, SettingsDto,
} from './finance.dto';
import { FINANCE_ROLES, MANAGERS, type Access } from './finance.policy';
import { PaymentsService } from './payments.service';
import { ReconciliationService } from './reconciliation.service';
import { RefundsService } from './refunds.service';
import { RegistersService } from './registers.service';
import { ReportsService } from './reports.service';

const FinanceStaff = () => Roles(...FINANCE_ROLES);
const FinanceManagers = () => Roles(...MANAGERS);

function accessOf(cafeId: string, user: AuthUser, membership?: { role: CafeRole }): Access {
  return { cafeId, userId: user.id, role: membership?.role ?? user.roles[0] ?? 'CAFE_STAFF' };
}

function csv(res: Response, filename: string, body: string) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
}

/** Finance domain under /api/v1/finance — payments, refunds, registers, expenses, reports. */
@Controller('finance')
export class FinanceController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly registers: RegistersService,
    private readonly expenses: ExpensesService,
    private readonly reconciliation: ReconciliationService,
    private readonly reports: ReportsService,
  ) {}

  // ---------- payments ----------

  @FinanceStaff() @Post('payments')
  createPayment(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: PaymentDto) {
    return this.payments.create(accessOf(c, u, m), d);
  }

  @FinanceStaff() @Get('payments')
  listPayments(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.payments.list(accessOf(c, u, m), q);
  }

  @FinanceStaff() @Get('payments/export')
  exportPayments(@Res() res: Response, @CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.payments.exportCsv(accessOf(c, u, m), q).then((body) => csv(res, 'payments.csv', body));
  }

  @FinanceStaff() @Get('payments/:id')
  getPayment(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.payments.get(accessOf(c, u, m), id);
  }

  // ---------- refunds (Managers create/approve; staff may read) ----------

  @FinanceManagers() @Post('refunds')
  createRefund(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: RefundDto) {
    return this.refunds.create(accessOf(c, u, m), d);
  }

  @FinanceStaff() @Get('refunds')
  listRefunds(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.refunds.list(accessOf(c, u, m), q);
  }

  @FinanceStaff() @Get('refunds/export')
  exportRefunds(@Res() res: Response, @CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.refunds.exportCsv(accessOf(c, u, m), q).then((body) => csv(res, 'refunds.csv', body));
  }

  @FinanceStaff() @Get('refunds/:id')
  getRefund(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.refunds.get(accessOf(c, u, m), id);
  }

  @FinanceManagers() @Post('refunds/:id/approve')
  approveRefund(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: RefundApproveDto) {
    return this.refunds.approve(accessOf(c, u, m), id, d);
  }

  @FinanceManagers() @Post('refunds/:id/reject')
  rejectRefund(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: RefundRejectDto) {
    return this.refunds.reject(accessOf(c, u, m), id, d);
  }

  // ---------- cash registers ----------

  @FinanceStaff() @Get('cash-registers')
  listRegisters(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }) {
    return this.registers.listRegisters(accessOf(c, u, m));
  }

  @FinanceManagers() @Post('cash-registers')
  createRegister(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: RegisterDto) {
    return this.registers.createRegister(accessOf(c, u, m), d);
  }

  // literal segment routes must precede 'cash-registers/:id'
  @FinanceStaff() @Get('cash-registers/sessions')
  listSessions(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.registers.sessions(accessOf(c, u, m), q);
  }

  @FinanceStaff() @Get('cash-registers/sessions/export')
  exportSessions(@Res() res: Response, @CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.registers.transactionsExportCsv(accessOf(c, u, m), q).then((body) => csv(res, 'cash-transactions.csv', body));
  }

  @FinanceStaff() @Get('cash-registers/transactions')
  listTransactions(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.registers.transactions(accessOf(c, u, m), q);
  }

  @FinanceStaff() @Get('cash-registers/sessions/:id')
  getSession(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.registers.sessionDetail(accessOf(c, u, m), id);
  }

  // Managers only: cashiers never close registers.
  @FinanceStaff() @Post('cash-registers/sessions/:id/close')
  closeSession(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: SessionCloseDto) {
    return this.registers.closeSession(accessOf(c, u, m), id, d);
  }

  @FinanceStaff() @Post('cash-registers/sessions/:id/transactions')
  addTransaction(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: CashTxDto) {
    return this.registers.addTransaction(accessOf(c, u, m), id, d);
  }

  @FinanceManagers() @Put('cash-registers/:id')
  updateRegister(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: RegisterDto) {
    return this.registers.updateRegister(accessOf(c, u, m), id, d);
  }

  @FinanceStaff() @Post('cash-registers/:id/open')
  openSession(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: SessionOpenDto) {
    return this.registers.openSession(accessOf(c, u, m), id, d);
  }

  @FinanceStaff() @Get('cash-registers/:id')
  getRegister(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.registers.register(accessOf(c, u, m), id);
  }

  // ---------- expenses ----------

  @FinanceStaff() @Get('expenses')
  listExpenses(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.expenses.list(accessOf(c, u, m), q);
  }

  @FinanceStaff() @Get('expenses/export')
  exportExpenses(@Res() res: Response, @CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.expenses.exportCsv(accessOf(c, u, m), q).then((body) => csv(res, 'expenses.csv', body));
  }

  @FinanceStaff() @Post('expenses')
  createExpense(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: ExpenseDto) {
    return this.expenses.create(accessOf(c, u, m), d);
  }

  @FinanceStaff() @Put('expenses/:id')
  updateExpense(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ExpenseDto) {
    return this.expenses.update(accessOf(c, u, m), id, d);
  }

  @FinanceManagers() @Post('expenses/:id/approve')
  approveExpense(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ExpenseApproveDto) {
    return this.expenses.approve(accessOf(c, u, m), id, d);
  }

  @FinanceManagers() @Post('expenses/:id/reject')
  rejectExpense(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ExpenseRejectDto) {
    return this.expenses.reject(accessOf(c, u, m), id, d);
  }

  @FinanceManagers() @Patch('expenses/:id/archive')
  archiveExpense(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ArchiveDto) {
    return this.expenses.archive(accessOf(c, u, m), id, d);
  }

  @FinanceStaff() @Get('expenses/:id')
  getExpense(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.expenses.get(accessOf(c, u, m), id);
  }

  // ---------- reconciliation ----------

  @FinanceStaff() @Get('reconciliation')
  listReconciliations(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.reconciliation.list(accessOf(c, u, m), q);
  }

  @FinanceStaff() @Get('reconciliation/export')
  exportReconciliations(@Res() res: Response, @CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: FinancePageQuery) {
    return this.reconciliation.exportCsv(accessOf(c, u, m), q).then((body) => csv(res, 'reconciliation.csv', body));
  }

  @FinanceManagers() @Post('reconciliation')
  createReconciliation(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: ReconciliationDto) {
    return this.reconciliation.create(accessOf(c, u, m), d);
  }

  @FinanceManagers() @Post('reconciliation/:id/resolve')
  resolveReconciliation(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ReconciliationResolveDto) {
    return this.reconciliation.resolve(accessOf(c, u, m), id, d);
  }

  @FinanceStaff() @Get('reconciliation/:id')
  getReconciliation(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.reconciliation.get(accessOf(c, u, m), id, true);
  }

  // ---------- reports ----------

  @FinanceStaff() @Get('dashboard')
  dashboard(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: ReportQuery) {
    return this.reports.dashboard(accessOf(c, u, m), q);
  }

  @FinanceStaff() @Get('reports/export')
  exportReport(@Res() res: Response, @CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: ExportQuery) {
    return this.reports.exportCsv(accessOf(c, u, m), q.report, q).then((body) => csv(res, `finance-${q.report}.csv`, body));
  }

  @FinanceStaff() @Get('reports/branches')
  branchReport(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: ReportQuery) {
    return this.reports.branches(accessOf(c, u, m), q);
  }

  @FinanceStaff() @Get('reports/products')
  productReport(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: ReportQuery) {
    return this.reports.products(accessOf(c, u, m), q);
  }

  @FinanceStaff() @Get('reports/:kind')
  report(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('kind') kind: string, @Query() q: ReportQuery) {
    return this.reports.report(accessOf(c, u, m), kind, q);
  }

  // ---------- settings ----------

  @FinanceStaff() @Get('settings')
  getSettings(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }) {
    return this.expenses.getSettings(accessOf(c, u, m));
  }

  @FinanceManagers() @Put('settings')
  updateSettings(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: SettingsDto) {
    return this.expenses.updateSettings(accessOf(c, u, m), d);
  }
}

/** Order payment view lives at /api/v1/orders/:id/payments (spec route), sharing finance services. */
@Controller('orders')
export class OrderPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @FinanceStaff() @Get(':id/payments')
  orderPayments(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.payments.orderPayments(accessOf(c, u, m), id);
  }
}
