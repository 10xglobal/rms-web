import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { Paginated, RentRevision } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { sendPdf } from '../documents/simple-pdf';
import { uuidParam } from '../properties/properties.controller';
import { CreateRentRevisionDto, RentRevisionFiltersDto } from './rent-revisions.dto';
import { RentRevisionsService } from './rent-revisions.service';

const READERS = ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT'] as const;

@ApiTags('rent revisions')
@ApiBearerAuth()
@Controller('rent-revisions')
export class RentRevisionsController {
  constructor(private readonly revisions: RentRevisionsService) {}

  @Roles(...READERS)
  @Get()
  list(@Query() query: RentRevisionFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<RentRevision>> {
    return this.revisions.list(query, user);
  }

  @Roles(...READERS)
  @Get(':id/notice/pdf')
  async notice(@Param('id', uuidParam('Rent revision')) id: string, @CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    const { bytes, filename } = await this.revisions.noticePdf(id, user);
    sendPdf(res, bytes, filename);
  }
}

@ApiTags('rent revisions')
@ApiBearerAuth()
@Controller('leases/:id/rent-revisions')
export class LeaseRentRevisionsController {
  constructor(private readonly revisions: RentRevisionsService) {}

  @Roles(...READERS)
  @Get()
  list(@Param('id', uuidParam('Lease')) id: string, @CurrentUser() user: AuthUser): Promise<RentRevision[]> {
    return this.revisions.forLease(id, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post()
  create(@Param('id', uuidParam('Lease')) id: string, @Body() body: CreateRentRevisionDto): Promise<RentRevision> {
    return this.revisions.create(id, body);
  }
}
