import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { File as FileRow } from '@prisma/client';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Env } from '../config/env';
import type { FileRef } from '../contract/types';
import { Errors } from '../common/errors/api-error';
import type { Db } from '../prisma/prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { type FileKind, cleanFileName, sniff } from './sniff';
import { StorageService } from './storage.service';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Shown when a HEIC photo is uploaded (QA-14). */
export const HEIC_MESSAGE =
  'HEIC photos cannot be shown in most browsers. Upload a JPEG or PNG instead (on an iPhone: Settings, Camera, Formats, Most Compatible).';

/** The part of a Multer file this service needs. */
export interface UploadedFileLike {
  buffer: Buffer;
  originalname?: string;
  size: number;
}

export interface UploadRules {
  /** Allowed kinds, checked against the real content. */
  accept: FileKind[];
  /** Message for a missing file, for example "Attach the signed agreement". */
  missingMessage: string;
  /** Message and field error for the wrong kind of file. */
  wrongTypeMessage: string;
  wrongTypeField: string;
}

@Injectable()
export class FilesService {
  private readonly secret: string;
  private readonly ttlSeconds: number;
  private readonly publicUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    config: ConfigService<Env, true>,
  ) {
    this.secret = config.get('FILE_URL_SECRET', { infer: true });
    this.ttlSeconds = config.get('FILE_URL_TTL_SECONDS', { infer: true });
    this.publicUrl = config.get('PUBLIC_API_URL', { infer: true });
  }

  /**
   * Validates an upload and stores its bytes. The database row is written with `db`, so a caller
   * can keep it in the same transaction as the record that points at it.
   */
  async store(db: Db, file: UploadedFileLike | undefined, rules: UploadRules, uploadedById: string | null): Promise<FileRow> {
    if (!file || file.size === 0) throw Errors.invalid(rules.missingMessage, { file: ['A file is required'] });
    if (file.size > MAX_UPLOAD_BYTES) {
      throw Errors.invalid('The file is larger than 10 MB', { file: ['Maximum size is 10 MB'] });
    }
    const detected = sniff(file.buffer);
    if (!detected || !rules.accept.includes(detected.kind)) {
      throw Errors.invalid(rules.wrongTypeMessage, { file: [rules.wrongTypeField] });
    }
    // Most browsers (Chrome, Edge, Firefox) cannot show HEIC, so a stored one would only ever be a
    // broken image (QA-14). Refuse it with a way out, there is no converter on the server.
    if (detected.contentType === 'image/heic') {
      throw Errors.invalid(HEIC_MESSAGE, { file: [HEIC_MESSAGE] });
    }
    return this.storeBytes(db, file.buffer, cleanFileName(file.originalname, detected.extension), detected.contentType, uploadedById);
  }

  /** Stores bytes the server produced or already trusts (signatures, seed files). */
  async storeBytes(db: Db, bytes: Buffer, name: string, contentType: string, uploadedById: string | null): Promise<FileRow> {
    const id = randomUUID();
    const storageKey = `${new Date().toISOString().slice(0, 7)}/${id}`;
    await this.storage.put(storageKey, bytes, contentType);
    return db.file.create({
      data: {
        id,
        name,
        contentType,
        sizeBytes: bytes.length,
        storageKey,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        uploadedById,
      },
    });
  }

  /** Contract FileRef with a fresh signed URL. */
  toRef(file: Pick<FileRow, 'id' | 'name' | 'contentType' | 'sizeBytes'>): FileRef {
    const exp = Math.floor(Date.now() / 1000) + this.ttlSeconds;
    const sig = this.sign(file.id, exp);
    return {
      id: file.id,
      name: file.name,
      contentType: file.contentType,
      sizeBytes: file.sizeBytes,
      url: `${this.publicUrl}/api/v1/files/${file.id}?exp=${exp}&sig=${sig}`,
    };
  }

  toRefOrNull(file: Pick<FileRow, 'id' | 'name' | 'contentType' | 'sizeBytes'> | null | undefined): FileRef | null {
    return file ? this.toRef(file) : null;
  }

  /** True when the signature matches and has not expired. */
  verify(id: string, exp: string | undefined, sig: string | undefined): boolean {
    if (!exp || !sig || !/^\d+$/.test(exp)) return false;
    const expiry = Number(exp);
    if (expiry < Math.floor(Date.now() / 1000)) return false;
    const expected = Buffer.from(this.sign(id, expiry));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  async read(id: string): Promise<{ file: FileRow; bytes: Buffer }> {
    const file = await this.prisma.file.findUnique({ where: { id } });
    if (!file) throw Errors.notFound('File');
    return { file, bytes: await this.storage.get(file.storageKey) };
  }

  private sign(id: string, exp: number): string {
    return createHmac('sha256', this.secret).update(`${id}.${exp}`).digest('base64url');
  }
}
