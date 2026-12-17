import { Injectable, Logger } from '@nestjs/common';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { pdfImage } from './pdf-image';
import { type Letterhead, simplePdf } from './simple-pdf';

/**
 * Builds every generated PDF with the property letterhead (handover 6.2): logo, name, address and
 * contacts from the Property record. Without a logo, or with one that cannot be embedded (SVG), the
 * header prints the name only. The header is read fresh each time, so a new logo shows at once.
 */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  async pdf(title: string, lines: readonly string[]): Promise<Buffer> {
    return simplePdf(title, lines, await this.letterhead());
  }

  async letterhead(): Promise<Letterhead | null> {
    const property = await this.prisma.property.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { name: true, address: true, city: true, contactPhone: true, contactEmail: true, logoFileId: true },
    });
    if (!property) return null;
    let logo = null;
    if (property.logoFileId) {
      try {
        const { file, bytes } = await this.files.read(property.logoFileId);
        logo = pdfImage(bytes, file.contentType);
      } catch (error) {
        this.logger.warn(`Logo could not be read, printing the name only: ${(error as Error).message}`);
      }
    }
    return {
      name: property.name,
      details: [`${property.address}, ${property.city}`, `Tel ${property.contactPhone}   ${property.contactEmail}`],
      logo,
    };
  }
}
