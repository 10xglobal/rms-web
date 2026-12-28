import { NotificationEvent } from '@prisma/client';
import { TEMPLATES } from '../../prisma/seed/catalog';
import { channelAllowed, escapeHtml, reminderEventFor, renderTemplate, templateVariables } from './templates';

describe('notification templates', () => {
  it('fills placeholders, tolerates inner spaces and blanks unknown ones', () => {
    expect(renderTemplate('Dear {{tenant_name}}, unit {{ unit_no }}{{nope}}.', { tenant_name: 'Nimal', unit_no: 'A-304' })).toBe(
      'Dear Nimal, unit A-304.',
    );
  });

  it('shows ISO dates as "02 Dec 2026" but leaves periods alone', () => {
    expect(renderTemplate('{{due_date}} {{invoice_no}}', { due_date: '2026-12-02', invoice_no: '2026-12' })).toBe('02 Dec 2026 2026-12');
  });

  it('lists the variables used, once each, in order', () => {
    expect(templateVariables('Rent for {{unit_no}}', 'Dear {{tenant_name}}, {{unit_no}} owes {{ amount }}')).toEqual([
      'unit_no',
      'tenant_name',
      'amount',
    ]);
  });

  it('escapes HTML', () => {
    expect(escapeHtml(`<b>"Tom" & 'Jerry'</b>`)).toBe('&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;');
  });

  it('respects channel preferences, except in app and critical email (D10)', () => {
    const off = { email: false, sms: false, whatsapp: false };
    expect(channelAllowed(null, 'SMS', 'PAYMENT_REMINDER')).toBe(true);
    expect(channelAllowed(off, 'SMS', 'PAYMENT_REMINDER')).toBe(false);
    expect(channelAllowed(off, 'EMAIL', 'RECEIPT_ISSUED')).toBe(false);
    expect(channelAllowed(off, 'EMAIL', 'OVERDUE_NOTICE')).toBe(true);
    expect(channelAllowed(off, 'SMS', 'OVERDUE_NOTICE')).toBe(false);
    expect(channelAllowed(off, 'IN_APP', 'RECEIPT_ISSUED')).toBe(true);
  });

  it('follows the reminder schedule worked example (due 05 Dec, 3 days before, overdue every 7)', () => {
    const schedule = { daysBeforeDue: 3, onDueDate: true, overdueEveryDays: 7 };
    const due = 5;
    const events = Array.from({ length: 25 }, (_, i) => i + 1)
      .map((day) => [day, reminderEventFor(due - day, schedule)] as const)
      .filter(([, event]) => event !== null);
    expect(events).toEqual([
      [2, 'PAYMENT_REMINDER'],
      [5, 'PAYMENT_DUE_TODAY'],
      [6, 'OVERDUE_NOTICE'],
      [13, 'OVERDUE_NOTICE'],
      [20, 'OVERDUE_NOTICE'],
    ]);
  });

  it('sends the overdue notice once when overdueEveryDays is 0, and skips switched off reminders', () => {
    const once = { daysBeforeDue: 0, onDueDate: false, overdueEveryDays: 0 };
    expect(reminderEventFor(3, once)).toBeNull();
    expect(reminderEventFor(0, once)).toBeNull();
    expect(reminderEventFor(-1, once)).toBe('OVERDUE_NOTICE');
    expect(reminderEventFor(-8, once)).toBeNull();
  });

  it('seeds an email and an in app template for every event, and no SMS or WhatsApp', () => {
    for (const event of Object.values(NotificationEvent)) {
      const channels = TEMPLATES.filter((t) => t.event === event).map((t) => t.channel).sort();
      expect({ event, channels }).toEqual({ event, channels: ['EMAIL', 'IN_APP'] });
    }
  });
});
