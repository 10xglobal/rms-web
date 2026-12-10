import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  sentAt: Date;
}

/**
 * Outbound email. Only the "log" driver exists so far: messages are written to the server log and
 * kept in a small in memory outbox (development and tests read links from it). A real provider
 * (Resend or SES, D11) plugs in here once the client has an account. Templates, retries and the
 * delivery log live in the notification dispatcher.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  private readonly outbox: MailMessage[] = [];

  constructor(private readonly config: ConfigService<Env, true>) {}

  send(to: string, subject: string, text: string): Promise<void> {
    const message: MailMessage = { to, subject, text, sentAt: new Date() };
    if (this.config.get('NODE_ENV', { infer: true }) !== 'production') {
      this.outbox.push(message);
      if (this.outbox.length > 50) this.outbox.shift();
    }
    this.logger.log(`To: ${to} | ${subject}\n${text}`);
    return Promise.resolve();
  }

  /** Messages sent since boot, newest last. Empty in production. */
  sent(): readonly MailMessage[] {
    return this.outbox;
  }
}
