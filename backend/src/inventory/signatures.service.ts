import { Injectable } from '@nestjs/common';
import type { Prisma, SignatureSubject, SignerType } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { Signature } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { currentContext } from '../common/context/request-context';
import { Errors } from '../common/errors/api-error';
import { isoDateTime } from '../common/time/dates';
import { FilesService, MAX_UPLOAD_BYTES } from '../files/files.service';
import type { Db } from '../prisma/prisma.service';

const SIGNATURE_INCLUDE = { file: true } satisfies Prisma.SignatureInclude;
type SignatureRow = Prisma.SignatureGetPayload<{ include: typeof SIGNATURE_INCLUDE }>;

const DATA_URL = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=\s]+)$/;

export interface SignInput {
  signerType: SignerType;
  signerName: string;
  imageDataUrl: string;
}

/**
 * Drawn signatures on inspections and settlements (handover 4.9 and 4.10). The PNG is stored as a
 * file with its SHA-256, and the caller's IP, user agent and time are kept as evidence.
 */
@Injectable()
export class SignaturesService {
  constructor(private readonly files: FilesService) {}

  /** A tenant may only sign as TENANT (403). A second signature of the same signer type is 409. */
  async sign(db: Db, subject: { type: SignatureSubject; id: string }, input: SignInput, user: AuthUser, at: Date): Promise<Signature> {
    if (user.role === 'TENANT' && input.signerType !== 'TENANT') throw Errors.forbidden();
    const existing = await db.signature.findUnique({
      where: { subjectType_subjectId_signerType: { subjectType: subject.type, subjectId: subject.id, signerType: input.signerType } },
      select: { id: true },
    });
    if (existing) throw Errors.conflict(`The ${input.signerType.toLowerCase()} has already signed`);
    const match = DATA_URL.exec(input.imageDataUrl);
    const bytes = match ? Buffer.from(match[2], 'base64') : Buffer.alloc(0);
    if (!match || bytes.length < 16 || bytes.length > MAX_UPLOAD_BYTES) {
      throw Errors.invalid('Draw a signature first', { imageDataUrl: ['Draw a signature first'] });
    }
    const contentType = match[1];
    const name = `signature-${subject.type.toLowerCase()}-${input.signerType.toLowerCase()}.${contentType === 'image/png' ? 'png' : 'jpg'}`;
    const file = await this.files.storeBytes(db, bytes, name, contentType, user.id);
    const context = currentContext();
    const row = await db.signature.create({
      data: {
        subjectType: subject.type,
        subjectId: subject.id,
        signerType: input.signerType,
        signerName: input.signerName,
        fileId: file.id,
        signedAt: at,
        ip: context.ip,
        userAgent: context.userAgent,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      },
      include: SIGNATURE_INCLUDE,
    });
    return this.toSignature(row);
  }

  async list(db: Db, type: SignatureSubject, id: string): Promise<Signature[]> {
    const rows = await db.signature.findMany({ where: { subjectType: type, subjectId: id }, include: SIGNATURE_INCLUDE, orderBy: { signedAt: 'asc' } });
    return rows.map((r) => this.toSignature(r));
  }

  async bothSigned(db: Db, type: SignatureSubject, id: string): Promise<boolean> {
    return (await db.signature.count({ where: { subjectType: type, subjectId: id } })) >= 2;
  }

  toSignature(row: SignatureRow): Signature {
    return {
      id: row.id,
      subjectType: row.subjectType,
      subjectId: row.subjectId,
      signerType: row.signerType,
      signerName: row.signerName,
      image: this.files.toRef(row.file),
      signedAt: isoDateTime(row.signedAt),
      ip: row.ip,
    };
  }
}
