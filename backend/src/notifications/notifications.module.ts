import { Global, Module } from '@nestjs/common';
import { NotificationDispatcher } from './dispatcher.service';
import { MailService } from './mail.service';
import { NotificationsController, NotificationTemplatesController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { Notifier } from './notifier';

/**
 * Notifications (handover 7): templates, per tenant channel preferences, the delivery log and the
 * dispatcher. Global, because billing, maintenance, settlements and the jobs all send messages.
 */
@Global()
@Module({
  controllers: [NotificationsController, NotificationTemplatesController],
  providers: [MailService, Notifier, NotificationDispatcher, NotificationsService],
  exports: [MailService, Notifier, NotificationDispatcher],
})
export class NotificationsModule {}
