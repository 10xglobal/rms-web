import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { Notification } from '@prisma/client';
import { ClockService } from '../common/time/clock.service';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { type MailAttachment, MailService } from './mail.service';

/** Tries per message before it is marked FAILED (handover 7.1). */
export const MAX_ATTEMPTS = 3;
const BATCH = 100;

export interface SendResult {
  /** True when the provider confirms delivery now (the log driver). Otherwise a webhook does it later. */
  delivered: boolean;
}

/**
 * Delivers QUEUED notifications. Email goes through MailService (with the stored document attached
 * when the row has one), SMS and WhatsApp are written to the log until the client has provider
 * accounts (D11). A failure is retried on the next run, up to
 * MAX_ATTEMPTS, then the row is FAILED with the reason. The scheduled jobs call `flush` every
 * minute, and services call `kick` right after a commit so receipts go out at once.
 */
@Injectable()
export class NotificationDispatcher implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Notifications');
  private running: Promise<number> | null = null;
  private again = false;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly clock: ClockService,
    private readonly files: FilesService,
  ) {}

  onApplicationBootstrap(): void {
    this.kick();
  }

  onApplicationShutdown(): void {
    this.stopped = true;
  }

  /** Starts a flush in the background. Safe to call often: runs never overlap. */
  kick(): void {
    if (this.stopped) return;
    if (this.running) {
      this.again = true;
      return;
    }
    void this.flush().catch((error: unknown) => this.logger.error(`Dispatch failed: ${String(error)}`));
  }

  /** Delivers everything queued now. Returns how many rows were processed. */
  async flush(): Promise<number> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.drain();
    try {
      return await this.running;
    } finally {
      this.running = null;
      if (this.again && !this.stopped) {
        this.again = false;
        this.kick();
      }
    }
  }

  private async drain(): Promise<number> {
    let processed = 0;
    const seen = new Set<string>();
    for (;;) {
      const batch = await this.prisma.notification.findMany({
        where: { status: 'QUEUED', id: { notIn: [...seen] } },
        orderBy: { createdAt: 'asc' },
        take: BATCH,
      });
      if (batch.length === 0) return processed;
      for (const row of batch) {
        seen.add(row.id);
        await this.deliver(row);
        processed++;
      }
    }
  }

  private async deliver(row: Notification): Promise<void> {
    const attempts = row.attempts + 1;
    try {
      const result = await this.send(row);
      await this.prisma.notification.update({
        where: { id: row.id },
        data: { status: result.delivered ? 'DELIVERED' : 'SENT', sentAt: this.clock.now(), attempts, failureReason: null },
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const failed = attempts >= MAX_ATTEMPTS;
      await this.prisma.notification.update({
        where: { id: row.id },
        data: { attempts, status: failed ? 'FAILED' : 'QUEUED', failureReason: reason.slice(0, 500) },
      });
      this.logger.warn(`${row.channel} to ${row.recipient} failed (attempt ${attempts}): ${reason}`);
    }
  }

  /** Provider call per channel. Overridable in tests to simulate failures. */
  async send(row: Notification): Promise<SendResult> {
    switch (row.channel) {
      case 'EMAIL':
        await this.mail.send(row.recipient, row.subject, row.body, await this.attachments(row));
        return { delivered: true };
      case 'SMS':
      case 'WHATSAPP':
        this.logger.log(`${row.channel} to ${row.recipient}: ${row.body}`);
        return { delivered: true };
      case 'IN_APP':
        return { delivered: true };
    }
  }

  private async attachments(row: Notification): Promise<MailAttachment[]> {
    if (!row.attachmentFileId) return [];
    const { file, bytes } = await this.files.read(row.attachmentFileId);
    return [{ filename: file.name, contentType: file.contentType, content: bytes }];
  }
}
