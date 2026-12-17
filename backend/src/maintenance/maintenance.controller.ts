import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { CostLine, FileRef, Invoice, MaintenanceJob, MaintenanceJobDetail, MaintenanceStaff, Paginated } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { FileUpload } from '../files/upload';
import { uuidParam } from '../properties/properties.controller';
import { CreateCostLineDto, CreateMaintenanceJobDto, MaintenanceFiltersDto, UpdateMaintenanceJobDto } from './maintenance.dto';
import { MaintenanceService } from './maintenance.service';

const READERS = ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE', 'TENANT'] as const;
const WORKERS = ['SUPER_ADMIN', 'MANAGER', 'MAINTENANCE'] as const;

@ApiTags('maintenance')
@ApiBearerAuth()
@Controller('maintenance-jobs')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Roles(...READERS)
  @Get()
  list(@Query() query: MaintenanceFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<MaintenanceJob>> {
    return this.maintenance.list(query, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'TENANT')
  @Post()
  create(@Body() body: CreateMaintenanceJobDto, @CurrentUser() user: AuthUser): Promise<MaintenanceJob> {
    return this.maintenance.create(body, user);
  }

  @Roles(...READERS)
  @Get(':id')
  get(@Param('id', uuidParam('Maintenance job')) id: string, @CurrentUser() user: AuthUser): Promise<MaintenanceJobDetail> {
    return this.maintenance.get(id, user);
  }

  @Roles(...WORKERS)
  @Patch(':id')
  update(@Param('id', uuidParam('Maintenance job')) id: string, @Body() body: UpdateMaintenanceJobDto, @CurrentUser() user: AuthUser): Promise<MaintenanceJob> {
    return this.maintenance.update(id, body, user);
  }

  @Roles(...WORKERS)
  @Post(':id/cost-lines')
  addCostLine(@Param('id', uuidParam('Maintenance job')) id: string, @Body() body: CreateCostLineDto, @CurrentUser() user: AuthUser): Promise<CostLine> {
    return this.maintenance.addCostLine(id, body, user);
  }

  @Roles(...WORKERS)
  @Delete(':id/cost-lines/:lineId')
  @HttpCode(204)
  async removeCostLine(
    @Param('id', uuidParam('Maintenance job')) id: string,
    @Param('lineId', uuidParam('Cost line')) lineId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.maintenance.removeCostLine(id, lineId, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'MAINTENANCE', 'TENANT')
  @Post(':id/photos')
  @FileUpload()
  addPhoto(
    @Param('id', uuidParam('Maintenance job')) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<FileRef> {
    return this.maintenance.addPhoto(id, file, user);
  }

  @Roles(...WORKERS)
  @Post(':id/complete')
  @HttpCode(200)
  complete(@Param('id', uuidParam('Maintenance job')) id: string, @CurrentUser() user: AuthUser): Promise<MaintenanceJob> {
    return this.maintenance.complete(id, user);
  }

  @Roles('SUPER_ADMIN', 'ACCOUNTANT')
  @Post(':id/invoice')
  invoice(@Param('id', uuidParam('Maintenance job')) id: string): Promise<Invoice> {
    return this.maintenance.invoice(id);
  }
}

@ApiTags('maintenance')
@ApiBearerAuth()
@Controller('maintenance-staff')
export class MaintenanceStaffController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Get()
  list(): Promise<MaintenanceStaff[]> {
    return this.maintenance.staff();
  }
}
