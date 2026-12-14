import type { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';

import { CurrentCafe, CurrentCafeMembership } from '../common/decorators/current-cafe.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';

import {
  ActionDto, AdjustmentDto, ArchiveDto, BranchAccessDto, BranchDto, IngredientCategoryDto, IngredientDto,
  PageQuery, POUpdateDto, ReceiveDto, RecipeDto, ReorderDto, ReversalDto, SettingsDto,
  SupplierDto, SupplierIngredientsDto, TransferCreateDto, TransferReceiveDto, WasteDto,
} from './inventory.dto';
import type { Access } from './inventory.policy';
import { InventoryService } from './inventory.service';
import { ProcurementService } from './procurement.service';
import { RecipesService } from './recipes.service';
import { StockService } from './stock.service';

const Staff = () => Roles('CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA', 'CAFE_STAFF');
const Managers = () => Roles('CAFE_OWNER', 'CAFE_MANAGER');
const WasteStaff = () => Roles('CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA');

/** The role always comes from the verified membership (CafeTenancyGuard), never from the request body. */
function accessOf(cafeId: string, user: AuthUser, membership?: { role: CafeRole }): Access {
  return { cafeId, userId: user.id, role: membership?.role ?? user.roles[0] ?? 'CAFE_STAFF' };
}

@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly service: InventoryService,
    private readonly stock: StockService,
    private readonly recipes: RecipesService,
    private readonly procurement: ProcurementService,
  ) {}

  @Staff() @Get('branches') branches(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m?: { role: CafeRole }) {
    return this.service.branches(accessOf(c, u, m));
  }
  @Managers() @Get('branches/all') branchList(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m?: { role: CafeRole }) {
    return this.service.branchList(accessOf(c, u, m));
  }
  @Managers() @Post('branches') createBranch(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: BranchDto) {
    return this.service.saveBranch(accessOf(c, u, m), d as never);
  }
  @Managers() @Put('branches/:id') updateBranch(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: BranchDto) {
    return this.service.saveBranch(accessOf(c, u, m), d as never, id);
  }
  @Managers() @Get('access') memberships(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }) {
    return this.service.memberships(accessOf(c, u, m));
  }
  @Managers() @Put('access') setAccess(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: BranchAccessDto) {
    return this.service.setBranchAccess(accessOf(c, u, m), d);
  }
  @Staff() @Get('settings') settings(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m?: { role: CafeRole }) {
    return this.service.settings(accessOf(c, u, m));
  }
  @Managers() @Put('settings') saveSettings(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: SettingsDto) {
    return this.service.saveSettings(accessOf(c, u, m), d);
  }
  @Staff() @Get('categories') categories(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.service.categories(accessOf(c, u, m), q as never);
  }
  @Managers() @Post('categories') createCategory(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: IngredientCategoryDto) {
    return this.service.saveCategory(accessOf(c, u, m), d as never);
  }
  @Managers() @Put('categories/reorder') reorder(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: ReorderDto) {
    return this.service.reorderCategories(accessOf(c, u, m), d.ids);
  }
  @Managers() @Put('categories/:id') updateCategory(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: IngredientCategoryDto) {
    return this.service.saveCategory(accessOf(c, u, m), d as never, id);
  }
  @Staff() @Get('ingredients') ingredients(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.service.ingredients(accessOf(c, u, m), q as never);
  }
  @Staff() @Get('ingredients/:id') ingredient(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.service.ingredient(accessOf(c, u, m), id);
  }
  @Managers() @Post('ingredients') createIngredient(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: IngredientDto) {
    return this.service.saveIngredient(accessOf(c, u, m), d as never);
  }
  @Managers() @Put('ingredients/:id') updateIngredient(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: IngredientDto) {
    return this.service.saveIngredient(accessOf(c, u, m), d as never, id);
  }
  @Managers() @Patch('ingredients/:id/archive') archiveIngredient(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ArchiveDto) {
    return this.service.archiveIngredient(accessOf(c, u, m), id, d.archived);
  }
  @Staff() @Get('suppliers') suppliers(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.service.suppliers(accessOf(c, u, m), q as never);
  }
  @Staff() @Get('suppliers/:id') supplier(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.service.supplier(accessOf(c, u, m), id);
  }
  @Managers() @Post('suppliers') createSupplier(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: SupplierDto) {
    return this.service.saveSupplier(accessOf(c, u, m), d as never);
  }
  @Managers() @Put('suppliers/:id') updateSupplier(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: SupplierDto) {
    return this.service.saveSupplier(accessOf(c, u, m), d as never, id);
  }
  @Managers() @Patch('suppliers/:id/archive') archiveSupplier(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ArchiveDto) {
    return this.service.archiveSupplier(accessOf(c, u, m), id, d.archived);
  }
  @Managers() @Put('suppliers/:id/ingredients') supplierIngredients(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: SupplierIngredientsDto) {
    return this.service.setSupplierIngredients(accessOf(c, u, m), id, d.ingredientIds);
  }
  @Staff() @Get('stock') stockBalances(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.stock.stock(accessOf(c, u, m), q as never);
  }
  @Staff() @Get('movements') movements(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery & { type?: string }) {
    return this.stock.movements(accessOf(c, u, m), q as never);
  }
  @WasteStaff() @Post('adjustments') adjust(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: AdjustmentDto) {
    return this.stock.adjust(accessOf(c, u, m), d);
  }
  @Managers() @Post('movements/:id/reverse') reverse(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ReversalDto) {
    return this.stock.reverse(accessOf(c, u, m), id, d);
  }
  @Staff() @Get('waste') wasteList(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.stock.wasteList(accessOf(c, u, m), q as never);
  }
  @WasteStaff() @Post('waste') waste(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: WasteDto) {
    return this.stock.waste(accessOf(c, u, m), d);
  }
  @Staff() @Get('batches') batches(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.stock.batches(accessOf(c, u, m), q as never);
  }
  @Staff() @Get('alerts') alerts(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery & { type?: string }) {
    return this.stock.alerts(accessOf(c, u, m), q as never);
  }
  @WasteStaff() @Post('alerts/refresh') refresh(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.stock.refreshAlerts(accessOf(c, u, m), q as never);
  }
  @Staff() @Patch('alerts/:id') acknowledge(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ArchiveDto) {
    return this.stock.acknowledgeAlert(accessOf(c, u, m), id, d.archived);
  }
  @Managers() @Get('reports') reports(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.stock.reports(accessOf(c, u, m), q as never);
  }
  @Managers() @Get('recipes') recipesList(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.recipes.list(accessOf(c, u, m), q as never);
  }
  @Managers() @Get('recipes/:id') recipe(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.recipes.get(accessOf(c, u, m), id);
  }
  @Managers() @Post('recipes') createRecipe(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: RecipeDto) {
    return this.recipes.save(accessOf(c, u, m), d);
  }
  @Staff() @Get('availability') recipeAvailability(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.recipes.available(accessOf(c, u, m), q.branchId ?? '');
  }
  @Staff() @Get('purchase-orders') poList(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.procurement.poList(accessOf(c, u, m), q as never);
  }
  @Staff() @Get('purchase-orders/:id') po(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.procurement.po(accessOf(c, u, m), id);
  }
  @Managers() @Post('purchase-orders') createPo(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: POUpdateDto) {
    return this.procurement.createPO(accessOf(c, u, m), d);
  }
  @Managers() @Put('purchase-orders/:id') updatePo(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: POUpdateDto) {
    return this.procurement.updatePO(accessOf(c, u, m), id, d);
  }
  @Staff() @Post('purchase-orders/:id/receive') receive(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ReceiveDto) {
    return this.procurement.receive(accessOf(c, u, m), id, d);
  }
  @Managers() @Post('purchase-orders/:id/:action') poAction(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Param('action') action: string, @Body() d: ActionDto) {
    return this.procurement.poAction(accessOf(c, u, m), id, action, d);
  }
  @Staff() @Get('transfers') transferList(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Query() q: PageQuery) {
    return this.procurement.transferList(accessOf(c, u, m), q as never);
  }
  @Staff() @Get('transfers/:id') transfer(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string) {
    return this.procurement.transfer(accessOf(c, u, m), id);
  }
  @Managers() @Post('transfers') createTransfer(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Body() d: TransferCreateDto) {
    return this.procurement.createTransfer(accessOf(c, u, m), d);
  }
  @Staff() @Post('transfers/:id/receive') receiveTransfer(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: TransferReceiveDto) {
    return this.procurement.receiveTransfer(accessOf(c, u, m), id, d);
  }
  @Managers() @Post('transfers/:id/close') closeTransfer(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Body() d: ActionDto) {
    return this.procurement.closeTransfer(accessOf(c, u, m), id, d);
  }
  @Staff() @Post('transfers/:id/:action') transferAction(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }, @Param('id') id: string, @Param('action') action: string, @Body() d: ActionDto) {
    return this.procurement.transferAction(accessOf(c, u, m), id, action, d);
  }
}
