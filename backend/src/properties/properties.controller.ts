import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Paginated, PaymentInfo, Property, Unit } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { Errors } from '../common/errors/api-error';
import { ListQueryDto } from '../common/pagination/pagination';
import { FileUpload } from '../files/upload';
import { CreatePropertyDto, CreateUnitDto, UnitFiltersDto, UpdatePropertyDto, UpdateUnitDto } from './properties.dto';
import { PropertiesService } from './properties.service';

/** Ids are UUIDs: anything else cannot exist, so it is a 404 like the mock. */
export const uuidParam = (what: string) => new ParseUUIDPipe({ exceptionFactory: () => Errors.notFound(what) });

@ApiTags('properties')
@ApiBearerAuth()
@Controller()
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE')
  @Get('properties')
  list(@Query() query: ListQueryDto): Promise<Paginated<Property>> {
    return this.properties.list(query);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE')
  @Get('properties/:id')
  get(@Param('id', uuidParam('Property')) id: string): Promise<Property> {
    return this.properties.get(id);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post('properties')
  create(@Body() body: CreatePropertyDto): Promise<Property> {
    return this.properties.create(body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Patch('properties/:id')
  update(@Param('id', uuidParam('Property')) id: string, @Body() body: UpdatePropertyDto): Promise<Property> {
    return this.properties.update(id, body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post('properties/:id/logo')
  @HttpCode(200)
  @FileUpload()
  logo(
    @Param('id', uuidParam('Property')) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<Property> {
    return this.properties.setLogo(id, file, user);
  }

  /** Any signed in role, tenants included: the only property data a tenant may read. */
  @Get('property/payment-info')
  paymentInfo(): Promise<PaymentInfo> {
    return this.properties.paymentInfo();
  }

  @Get('units')
  units(@Query() query: UnitFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<Unit>> {
    return this.properties.listUnits(query, user);
  }

  @Get('units/:id')
  unit(@Param('id', uuidParam('Unit')) id: string, @CurrentUser() user: AuthUser): Promise<Unit> {
    return this.properties.getUnit(id, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post('units')
  createUnit(@Body() body: CreateUnitDto): Promise<Unit> {
    return this.properties.createUnit(body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Patch('units/:id')
  updateUnit(@Param('id', uuidParam('Unit')) id: string, @Body() body: UpdateUnitDto): Promise<Unit> {
    return this.properties.updateUnit(id, body);
  }
}
