import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AgreementDocument, Lease, Paginated } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { contentDisposition } from '../files/content-disposition';
import { FileUpload } from '../files/upload';
import { uuidParam } from '../properties/properties.controller';
import { AgreementUploadDto, CreateLeaseDto, LeaseFiltersDto, RenewLeaseDto, TerminateLeaseDto, UpdateLeaseDto } from './leases.dto';
import { LeasesService } from './leases.service';

@ApiTags('leases')
@ApiBearerAuth()
@Controller('leases')
export class LeasesController {
  constructor(private readonly leases: LeasesService) {}

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT')
  @Get()
  list(@Query() query: LeaseFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<Lease>> {
    return this.leases.list(query, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT')
  @Get(':id')
  get(@Param('id', uuidParam('Lease')) id: string, @CurrentUser() user: AuthUser): Promise<Lease> {
    return this.leases.get(id, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post()
  create(@Body() body: CreateLeaseDto): Promise<Lease> {
    return this.leases.create(body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Patch(':id')
  update(@Param('id', uuidParam('Lease')) id: string, @Body() body: UpdateLeaseDto): Promise<Lease> {
    return this.leases.update(id, body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post(':id/renew')
  @HttpCode(200)
  renew(@Param('id', uuidParam('Lease')) id: string, @Body() body: RenewLeaseDto): Promise<Lease> {
    return this.leases.renew(id, body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post(':id/terminate')
  @HttpCode(200)
  terminate(@Param('id', uuidParam('Lease')) id: string, @Body() body: TerminateLeaseDto): Promise<Lease> {
    return this.leases.terminate(id, body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT')
  @Get(':id/agreements')
  agreements(@Param('id', uuidParam('Lease')) id: string, @CurrentUser() user: AuthUser): Promise<AgreementDocument[]> {
    return this.leases.agreements(id, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post(':id/agreements')
  @FileUpload({ notes: { type: 'string' } })
  upload(
    @Param('id', uuidParam('Lease')) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: AgreementUploadDto,
    @CurrentUser() user: AuthUser,
  ): Promise<AgreementDocument> {
    return this.leases.uploadAgreement(id, file, body.notes, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT')
  @Get(':id/agreements/:agreementId/download')
  async download(
    @Param('id', uuidParam('Lease')) id: string,
    @Param('agreementId', uuidParam('Agreement')) agreementId: string,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.leases.agreementFile(id, agreementId, user);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Length', String(file.bytes.length));
    res.setHeader('Content-Disposition', contentDisposition('attachment', file.name));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(file.bytes);
  }
}
