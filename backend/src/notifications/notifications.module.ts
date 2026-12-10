import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';

/** Slice 1: outbound mail only. Templates, channels and the delivery log come in slice 5. */
@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class NotificationsModule {}
