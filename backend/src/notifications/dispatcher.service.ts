import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Notification, NotificationEvent } from '@prisma/client';
import { ClockService } from '../common/time/clock.service';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import type { Env } from '../config/env';
import { type MailAttachment, MailService } from './mail.service';
import {
  ProviderError,
  smsSender,
  type TextResult,
  type TextSettings,
  whatsappSender,
} from './text-messages';

/** Tries per message before it is marked FAILED (handover 7.1). */
export const MAX_ATTEMPTS = 3;
const BATCH = 100;

export interface SendResult {
  /** True when the provider confirms delivery now (the log driver). Otherwise a webhook does it later. */
  delivered: boolean;
}

/** Builds the PDF an email carries from its related record (`Notification.relatedId`). */
export type AttachmentRenderer = (relatedId: string) => Promise<MailAttachment>;

/**
 * Delivers QUEUED notifications. Email goes through MailService (with the stored document attached
 * when the row has one), SMS through Notify.lk or Twilio, WhatsApp through the Meta Cloud API. With
 * the "log" drivers (the default) SMS and WhatsApp are written to the server log (D11). A failure is retried on the next run, up to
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
    config: ConfigService<Env, true>,
  ) {
    const keys: (keyof TextSettings)[] = [
      'SMS_DRIVER',
      'NOTIFYLK_BASE_URL',
      'NOTIFYLK_USER_ID',
      'NOTIFYLK_API_KEY',
      'NOTIFYLK_SENDER_ID',
      'TWILIO_BASE_URL',
      'TWILIO_ACCOUNT_SID',
      'TWILIO_AUTH_TOKEN',
      'TWILIO_FROM',
      'WHATSAPP_DRIVER',
      'WHATSAPP_BASE_URL',
      'WHATSAPP_API_VERSION',
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_TEMPLATE',
      'WHATSAPP_TEMPLATE_LANGUAGE',
    ];
    const settings = Object.fromEntries(
      keys.map((key) => [key, config.get(key, { infer: true })]),
    ) as TextSettings;
    this.sms = smsSender(settings);
    this.whatsapp = whatsappSender(settings);
  }

  private readonly sms: ((to: string, body: string) => Promise<TextResult>) | null;
  private readonly whatsapp: ((to: string, body: string) => Promise<TextResult>) | null;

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
    void this.flush().catch((error: unknown) =>
      this.logger.error(`Dispatch failed: ${String(error)}`),
    );
  }

  /**
   * Resolves once no flush is running, including the follow up runs that kicks during a flush
   * start. On Vercel the function is frozen after the response, so this is handed to `waitUntil`.
   */
  async whenIdle(): Promise<void> {
    while (this.running) {
      await this.running.catch(() => 0);
      // Let flush's own `finally` run first: it may start the next round.
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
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
        data: {
          status: result.delivered ? 'DELIVERED' : 'SENT',
          sentAt: this.clock.now(),
          attempts,
          failureReason: null,
        },
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // A wrong number or a refused login never works on a retry, so it fails at once.
      const failed =
        attempts >= MAX_ATTEMPTS || (error instanceof ProviderError && error.permanent);
      await this.prisma.notification.update({
        where: { id: row.id },
        data: {
          attempts,
          status: failed ? 'FAILED' : 'QUEUED',
          failureReason: reason.slice(0, 500),
        },
      });
      this.logger.warn(
        `${row.channel} to ${row.recipient} failed (attempt ${attempts}): ${reason}`,
      );
    }
  }

  /** Provider call per channel. Overridable in tests to simulate failures. */
  async send(row: Notification): Promise<SendResult> {
    switch (row.channel) {
      case 'EMAIL':
        await this.mail.send(row.recipient, row.subject, row.body, await this.attachments(row));
        return { delivered: true };
      case 'SMS':
      case 'WHATSAPP': {
        const sender = row.channel === 'SMS' ? this.sms : this.whatsapp;
        if (!sender) {
          this.logger.log(`${row.channel} to ${row.recipient}: ${row.body}`);
          return { delivered: true };
        }
        // Accepted by the provider: SENT. Handset delivery would need the provider's webhook.
        const result = await sender(row.recipient, row.body);
        return { delivered: result.delivered };
      }
      case 'IN_APP':
        return { delivered: true };
    }
  }

  private readonly renderers = new Map<NotificationEvent, AttachmentRenderer>();

  /**
   * Emails of `event` get the PDF `render` builds for their related record, at send time, so the
   * mail has the same document the app downloads (receipts, rent revision notices). Stored
   * documents (statements, settlement letters) use `attachmentFileId` instead.
   */
  registerAttachment(event: NotificationEvent, render: AttachmentRenderer): void {
    this.renderers.set(event, render);
  }

  private async attachments(row: Notification): Promise<MailAttachment[]> {
    if (row.attachmentFileId) {
      const { file, bytes } = await this.files.read(row.attachmentFileId);
      return [{ filename: file.name, contentType: file.contentType, content: bytes }];
    }
    const render = this.renderers.get(row.event);
    return render && row.relatedId ? [await render(row.relatedId)] : [];
  }
}
