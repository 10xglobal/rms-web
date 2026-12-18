import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { Env } from '../config/env';

export interface MailAttachment {
  filename: string;
  contentType: string;
  content: Buffer;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  /** Attachment names, for the outbox. The bytes are not kept. */
  attachments: string[];
  sentAt: Date;
}

/**
 * Outbound email (D11). `EMAIL_DRIVER=log` writes messages to the server log, `smtp` sends them
 * through any SMTP server: Resend (smtp.resend.com), Amazon SES, Gmail, or Mailpit on a developer
 * machine. Outside production every message is also kept in a small in memory outbox, which the
 * tests read links from. Templates, retries and the delivery log live in the dispatcher: a thrown
 * error here is retried there.
 */
@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger('Mail');
  private readonly outbox: MailMessage[] = [];
  private readonly from: string;
  private readonly transport: Transporter | null;

  constructor(private readonly config: ConfigService<Env, true>) {
    this.from = config.get('EMAIL_FROM', { infer: true });
    this.transport =
      config.get('EMAIL_DRIVER', { infer: true }) === 'smtp'
        ? createTransport({
            host: config.get('SMTP_HOST', { infer: true }) ?? undefined,
            port: config.get('SMTP_PORT', { infer: true }),
            secure: config.get('SMTP_SECURE', { infer: true }),
            auth: this.auth(),
            connectionTimeout: 15_000,
            greetingTimeout: 15_000,
            socketTimeout: 30_000,
          })
        : null;
  }

  /** Checks the SMTP login at startup. A provider outage must not stop the API, so this only warns. */
  async onModuleInit(): Promise<void> {
    if (!this.transport) {
      if (this.config.get('NODE_ENV', { infer: true }) === 'production') {
        this.logger.warn('EMAIL_DRIVER=log in production: emails are written to the log and never sent');
      }
      return;
    }
    try {
      await this.transport.verify();
      this.logger.log(`Email: SMTP ${this.config.get('SMTP_HOST', { infer: true })}:${this.config.get('SMTP_PORT', { infer: true })}`);
    } catch (error) {
      this.logger.warn(`Email: SMTP server not reachable yet (${error instanceof Error ? error.message : String(error)}). Messages stay queued and are retried.`);
    }
  }

  async send(to: string, subject: string, text: string, attachments: readonly MailAttachment[] = []): Promise<void> {
    if (this.transport) {
      await this.transport.sendMail({
        from: this.from,
        to,
        subject,
        text,
        attachments: attachments.map((a) => ({ filename: a.filename, contentType: a.contentType, content: a.content })),
      });
    } else {
      const files = attachments.length ? `\nAttached: ${attachments.map((a) => `${a.filename} (${a.content.length} bytes)`).join(', ')}` : '';
      this.logger.log(`To: ${to} | ${subject}\n${text}${files}`);
    }
    if (this.config.get('NODE_ENV', { infer: true }) !== 'production') {
      this.outbox.push({ to, subject, text, attachments: attachments.map((a) => a.filename), sentAt: new Date() });
      if (this.outbox.length > 50) this.outbox.shift();
    }
  }

  /** Messages sent since boot, newest last. Empty in production. */
  sent(): readonly MailMessage[] {
    return this.outbox;
  }

  private auth(): { user: string; pass: string } | undefined {
    const user = this.config.get('SMTP_USER', { infer: true });
    const pass = this.config.get('SMTP_PASSWORD', { infer: true });
    return user && pass ? { user, pass } : undefined;
  }
}
