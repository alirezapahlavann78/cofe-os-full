import { type AuthUser } from '@cafe/contracts/auth';
import { Controller, Get, Post, Put, Patch, Body, Query, Param } from '@nestjs/common';

import { CurrentCafe } from '../common/decorators/current-cafe.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';

import {
  ArchiveDto,
  AvailabilityDto,
  CategoryDto,
  GroupDto,
  ProductDto,
  QrDto,
  SearchDto,
  TableDto,
} from './catalog.dto';
import { CatalogService } from './catalog.service';
const Staff = () => Roles('CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA', 'CAFE_STAFF');
@Controller()
@Roles('CAFE_OWNER', 'CAFE_MANAGER')
export class CatalogController {
  constructor(private readonly service: CatalogService) {}
  @Staff() @Get('menu/preview') preview(@CurrentCafe() c: string) {
    return this.service.preview(c);
  }
  @Staff() @Get('menu/categories') categories(@CurrentCafe() c: string, @Query() q: SearchDto) {
    return this.service.repo.categories(c, q);
  }
  @Post('menu/categories') category(@CurrentCafe() c: string, @Body() d: CategoryDto) {
    return this.service.category(c, d);
  }
  @Put('menu/categories/:id') updateCategory(
    @CurrentCafe() c: string,
    @Param('id') id: string,
    @Body() d: CategoryDto,
  ) {
    return this.service.category(c, d, id);
  }
  @Get('menu/groups') groups(@CurrentCafe() c: string) {
    return this.service.repo.groups(c);
  }
  @Post('menu/groups') group(@CurrentCafe() c: string, @Body() d: GroupDto) {
    return this.service.group(c, d);
  }
  @Put('menu/groups/:id') updateGroup(
    @CurrentCafe() c: string,
    @Param('id') id: string,
    @Body() d: GroupDto,
  ) {
    return this.service.group(c, d, id);
  }
  @Staff()
  @Get('menu/products') products(@CurrentCafe() c: string, @Query() q: SearchDto) {
    return this.service.repo.products(c, q);
  }
  @Staff()
  @Get('menu/products/:id') product(@CurrentCafe() c: string, @Param('id') id: string) {
    return this.service.repo.product(c, id);
  }
  @Post('menu/products') createProduct(@CurrentCafe() c: string, @Body() d: ProductDto) {
    return this.service.product(c, d);
  }
  @Put('menu/products/:id') updateProduct(
    @CurrentCafe() c: string,
    @Param('id') id: string,
    @Body() d: ProductDto,
  ) {
    return this.service.product(c, d, id);
  }
  @Patch('menu/products/:id/archive') archive(
    @CurrentCafe() c: string,
    @Param('id') id: string,
    @Body() d: ArchiveDto,
  ) {
    return this.service.archive(c, id, d.archived);
  }
  @Patch('menu/availability') availability(@CurrentCafe() c: string, @Body() d: AvailabilityDto) {
    return this.service.availability(c, d);
  }
  @Staff()
  @Get('tables') tables(@CurrentCafe() c: string, @CurrentUser() user: AuthUser) {
    return this.service.repo.tables(c, ['CAFE_OWNER', 'CAFE_MANAGER'].includes(user.roles[0]));
  }
  @Post('tables') createTable(@CurrentCafe() c: string, @Body() d: TableDto) {
    return this.service.table(c, d);
  }
  @Put('tables/:id') updateTable(@CurrentCafe() c: string, @Param('id') id: string, @Body() d: TableDto) {
    return this.service.table(c, d, id);
  }
  @Post('tables/:id/qr') qr(@CurrentCafe() c: string, @Param('id') id: string, @Body() d: QrDto) {
    return this.service.qr(c, id, d.issue);
  }
}
@Controller('public/menu')
export class PublicMenuController {
  constructor(private readonly service: CatalogService) {}
  @Public()
  @Get(':token') read(@Param('token') token: string) {
    return this.service.publicMenu(token);
  }
}
