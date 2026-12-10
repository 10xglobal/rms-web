import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { FileRef, Inspection, InspectionComparison, InspectionDetail, InspectionLine, InventoryItem, Paginated, Signature } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { sendPdf } from '../documents/simple-pdf';
import { FileUpload } from '../files/upload';
import { uuidParam } from '../properties/properties.controller';
import { InspectionsService } from './inspections.service';
import {
  CreateInspectionDto,
  CreateInventoryItemDto,
  CreateSignatureDto,
  InspectionFiltersDto,
  InventoryFiltersDto,
  UpdateInspectionLineDto,
  UpdateInventoryItemDto,
} from './inventory.dto';
import { InventoryService } from './inventory.service';

const STAFF = ['SUPER_ADMIN', 'MANAGER', 'MAINTENANCE'] as const;
const OWNERS = ['SUPER_ADMIN', 'MANAGER'] as const;

@ApiTags('inventory')
@ApiBearerAuth()
@Controller('inventory-items')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE')
  @Get()
  list(@Query() query: InventoryFiltersDto): Promise<Paginated<InventoryItem>> {
    return this.inventory.list(query);
  }

  @Roles(...OWNERS)
  @Post()
  create(@Body() body: CreateInventoryItemDto): Promise<InventoryItem> {
    return this.inventory.create(body);
  }

  @Roles(...STAFF)
  @Patch(':id')
  update(@Param('id', uuidParam('Inventory item')) id: string, @Body() body: UpdateInventoryItemDto): Promise<InventoryItem> {
    return this.inventory.update(id, body);
  }

  @Roles(...OWNERS)
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', uuidParam('Inventory item')) id: string): Promise<void> {
    await this.inventory.remove(id);
  }

  @Roles(...STAFF)
  @Post(':id/photos')
  @FileUpload()
  addPhoto(
    @Param('id', uuidParam('Inventory item')) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<FileRef> {
    return this.inventory.addPhoto(id, file, user);
  }
}

@ApiTags('inspections')
@ApiBearerAuth()
@Controller('inspections')
export class InspectionsController {
  constructor(private readonly inspections: InspectionsService) {}

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE', 'TENANT')
  @Get()
  list(@Query() query: InspectionFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<Inspection>> {
    return this.inspections.list(query, user);
  }

  @Roles(...OWNERS)
  @Post()
  create(@Body() body: CreateInspectionDto, @CurrentUser() user: AuthUser): Promise<InspectionDetail> {
    return this.inspections.create(body, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE', 'TENANT')
  @Get(':id')
  get(@Param('id', uuidParam('Inspection')) id: string, @CurrentUser() user: AuthUser): Promise<InspectionDetail> {
    return this.inspections.get(id, user);
  }

  @Roles(...STAFF)
  @Patch(':id/lines/:lineId')
  updateLine(
    @Param('id', uuidParam('Inspection')) id: string,
    @Param('lineId', uuidParam('Inspection line')) lineId: string,
    @Body() body: UpdateInspectionLineDto,
  ): Promise<InspectionLine> {
    return this.inspections.updateLine(id, lineId, body);
  }

  @Roles(...STAFF)
  @Post(':id/lines/:lineId/photos')
  @FileUpload()
  addLinePhoto(
    @Param('id', uuidParam('Inspection')) id: string,
    @Param('lineId', uuidParam('Inspection line')) lineId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<FileRef> {
    return this.inspections.addLinePhoto(id, lineId, file, user);
  }

  @Roles(...STAFF)
  @Post(':id/complete')
  @HttpCode(200)
  complete(@Param('id', uuidParam('Inspection')) id: string): Promise<Inspection> {
    return this.inspections.complete(id);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'TENANT')
  @Post(':id/signatures')
  sign(@Param('id', uuidParam('Inspection')) id: string, @Body() body: CreateSignatureDto, @CurrentUser() user: AuthUser): Promise<Signature> {
    return this.inspections.sign(id, body, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT')
  @Get(':id/compare')
  compare(@Param('id', uuidParam('Inspection')) id: string, @CurrentUser() user: AuthUser): Promise<InspectionComparison> {
    return this.inspections.compare(id, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE', 'TENANT')
  @Get(':id/pdf')
  async pdf(@Param('id', uuidParam('Inspection')) id: string, @CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    const file = await this.inspections.pdf(id, user);
    sendPdf(res, file.bytes, file.filename);
  }
}
