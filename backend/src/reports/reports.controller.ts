import { Controller, Get, Header, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import type { ReportDocument } from './report-file';
import { reportFile } from './report-file';
import { IncomeExpenseQueryDto, ProfitLossQueryDto, ReportQueryDto, TenantStatementQueryDto } from './reports.dto';
import { DocumentsService } from '../documents/documents.service';
import { ReportsService } from './reports.service';

const FINANCE = ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT'] as const;

/**
 * Reports (contract 2.12). JSON by default; `format=pdf` or `format=xlsx` downloads the same
 * figures as a file, so the screen and the export always agree.
 */
@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly documents: DocumentsService,
  ) {}

  @Roles(...FINANCE, 'TENANT')
  @Get('tenant-statement')
  @Header('Cache-Control', 'private, no-store')
  async tenantStatement(@Query() query: TenantStatementQueryDto, @CurrentUser() user: AuthUser) {
    const report = await this.reports.tenantStatement(query, user);
    return this.respond(query, report, (r) => this.reports.statementDocument(r));
  }

  @Roles(...FINANCE)
  @Get('income-expense')
  @Header('Cache-Control', 'private, no-store')
  async incomeExpense(@Query() query: IncomeExpenseQueryDto) {
    const report = await this.reports.incomeExpense(query.month);
    return this.respond(query, report, (r) => this.reports.incomeExpenseDocument(r));
  }

  @Roles(...FINANCE)
  @Get('profit-loss')
  @Header('Cache-Control', 'private, no-store')
  async profitLoss(@Query() query: ProfitLossQueryDto) {
    const report = await this.reports.profitLoss(query.year);
    return this.respond(query, report, (r) => this.reports.profitLossDocument(r));
  }

  @Roles(...FINANCE)
  @Get('arrears')
  @Header('Cache-Control', 'private, no-store')
  async arrears(@Query() query: ReportQueryDto) {
    const report = await this.reports.arrears();
    return this.respond(query, report, (r) => this.reports.arrearsDocument(r));
  }

  @Roles(...FINANCE)
  @Get('occupancy')
  @Header('Cache-Control', 'private, no-store')
  async occupancy(@Query() query: ReportQueryDto) {
    const report = await this.reports.occupancy();
    return this.respond(query, report, (r) => this.reports.occupancyDocument(r));
  }

  /** The JSON report, or the same figures as a PDF or Excel download. */
  private async respond<T>(query: ReportQueryDto, report: T, toDocument: (report: T) => ReportDocument): Promise<T | StreamableFile> {
    if (!query.format || query.format === 'json') return report;
    return reportFile(query.format, toDocument(report), (title, lines) => this.documents.pdf(title, lines));
  }
}
