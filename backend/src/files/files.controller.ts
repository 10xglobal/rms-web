import { Controller, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/auth/decorators';
import { Errors } from '../common/errors/api-error';
import { contentDisposition } from './content-disposition';
import { FilesService } from './files.service';

@ApiTags('files')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  /** PUBLIC: the signed URL is the credential (handover 3.13 and 6.1). */
  @Public()
  @Get(':id')
  async get(
    @Param('id', new ParseUUIDPipe({ exceptionFactory: () => Errors.notFound('File') })) id: string,
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (!this.files.verify(id, exp, sig)) throw Errors.forbidden('This link has expired. Reload the page to get a new one.');
    const { file, bytes } = await this.files.read(id);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Content-Disposition', contentDisposition('inline', file.name));
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (file.contentType === 'image/svg+xml') res.setHeader('Content-Security-Policy', 'sandbox');
    res.end(bytes);
  }
}
