import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { internationalNumber, ProviderError, smsSender, templateText, type TextSettings, whatsappSender } from './text-messages';

interface Seen {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: string;
}

/** A stand in for the provider APIs: records each request and answers with the next reply. */
describe('SMS and WhatsApp drivers', () => {
  let server: Server;
  let base: string;
  const seen: Seen[] = [];
  let reply: { status: number; body: unknown } = { status: 200, body: {} };

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        seen.push({ method: req.method ?? '', path: req.url ?? '', headers: req.headers, body });
        res.writeHead(reply.status, { 'Content-Type': 'application/json' });
        res.end(typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body));
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((done) => server.close(() => done())));
  beforeEach(() => (seen.length = 0));

  const settings = (overrides: Partial<TextSettings> = {}): TextSettings => ({
    SMS_DRIVER: 'log',
    NOTIFYLK_BASE_URL: `${base}/notify`,
    NOTIFYLK_USER_ID: '1234',
    NOTIFYLK_API_KEY: 'nlk-key',
    NOTIFYLK_SENDER_ID: 'Lakeview',
    TWILIO_BASE_URL: `${base}/twilio`,
    TWILIO_ACCOUNT_SID: 'AC123',
    TWILIO_AUTH_TOKEN: 'tw-token',
    TWILIO_FROM: '+15005550006',
    WHATSAPP_DRIVER: 'log',
    WHATSAPP_BASE_URL: `${base}/meta`,
    WHATSAPP_API_VERSION: 'v21.0',
    WHATSAPP_PHONE_NUMBER_ID: '555000',
    WHATSAPP_ACCESS_TOKEN: 'wa-token',
    WHATSAPP_TEMPLATE: 'rms_notification',
    WHATSAPP_TEMPLATE_LANGUAGE: 'en',
    ...overrides,
  });

  it('turns stored numbers into international ones', () => {
    expect(internationalNumber('+94 77 123 4567')).toBe('94771234567');
    expect(internationalNumber('077-123-4567')).toBe('94771234567');
    expect(internationalNumber('+44 20 7946 0958')).toBe('442079460958');
    expect(() => internationalNumber('12345')).toThrow(ProviderError);
  });

  it('keeps the log drivers local', () => {
    expect(smsSender(settings())).toBeNull();
    expect(whatsappSender(settings())).toBeNull();
  });

  it('sends an SMS through Notify.lk', async () => {
    reply = { status: 200, body: { status: 'success', data: 'Sent' } };
    const result = await smsSender(settings({ SMS_DRIVER: 'notifylk' }))!('+94 77 123 4567', 'Rent of Rs. 125,000.00 is due on 05 Jan 2027.');
    expect(result).toEqual({ delivered: false });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ method: 'POST', path: '/notify/send' });
    expect(Object.fromEntries(new URLSearchParams(seen[0].body))).toEqual({
      user_id: '1234',
      api_key: 'nlk-key',
      sender_id: 'Lakeview',
      to: '94771234567',
      message: 'Rent of Rs. 125,000.00 is due on 05 Jan 2027.',
    });
  });

  it('treats a Notify.lk refusal as permanent', async () => {
    reply = { status: 200, body: { status: 'error', errors: { api_key: ['Invalid'] } } };
    const send = smsSender(settings({ SMS_DRIVER: 'notifylk' }))!;
    await expect(send('0771234567', 'x')).rejects.toMatchObject({ permanent: true, message: expect.stringContaining('Invalid') });
  });

  it('sends an SMS through Twilio with basic auth', async () => {
    reply = { status: 201, body: { sid: 'SM1', status: 'queued' } };
    const result = await smsSender(settings({ SMS_DRIVER: 'twilio' }))!('0771234567', 'Hello');
    expect(result).toEqual({ delivered: false, providerId: 'SM1' });
    expect(seen[0].path).toBe('/twilio/2010-04-01/Accounts/AC123/Messages.json');
    expect(seen[0].headers.authorization).toBe(`Basic ${Buffer.from('AC123:tw-token').toString('base64')}`);
    expect(Object.fromEntries(new URLSearchParams(seen[0].body))).toEqual({ To: '+94771234567', From: '+15005550006', Body: 'Hello' });
  });

  it('retries server errors and throttling, but not a bad request', async () => {
    const send = smsSender(settings({ SMS_DRIVER: 'twilio' }))!;
    reply = { status: 503, body: 'Service Unavailable' };
    await expect(send('0771234567', 'x')).rejects.toMatchObject({ permanent: false });
    reply = { status: 429, body: { message: 'Too many requests' } };
    await expect(send('0771234567', 'x')).rejects.toMatchObject({ permanent: false });
    reply = { status: 400, body: { code: 21211, message: "The 'To' number is not valid" } };
    await expect(send('0771234567', 'x')).rejects.toMatchObject({ permanent: true, message: "Twilio answered 400: The 'To' number is not valid" });
  });

  it('reports an unreachable provider as worth retrying', async () => {
    const send = smsSender(settings({ SMS_DRIVER: 'twilio', TWILIO_BASE_URL: 'http://127.0.0.1:1' }))!;
    await expect(send('0771234567', 'x')).rejects.toMatchObject({ permanent: false, message: expect.stringContaining('Twilio not reachable') });
  });

  it('sends WhatsApp messages as the approved template with the text as its parameter', async () => {
    reply = { status: 200, body: { messages: [{ id: 'wamid.1' }] } };
    const body = 'Dear Amaya,\nyour rent of Rs. 125,000.00\tis due.';
    const result = await whatsappSender(settings({ WHATSAPP_DRIVER: 'meta' }))!('+94 77 123 4567', body);
    expect(result).toEqual({ delivered: false, providerId: 'wamid.1' });
    expect(seen[0]).toMatchObject({ method: 'POST', path: '/meta/v21.0/555000/messages' });
    expect(seen[0].headers.authorization).toBe('Bearer wa-token');
    expect(JSON.parse(seen[0].body)).toEqual({
      messaging_product: 'whatsapp',
      to: '94771234567',
      type: 'template',
      template: {
        name: 'rms_notification',
        language: { code: 'en' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: 'Dear Amaya, your rent of Rs. 125,000.00 is due.' }] }],
      },
    });
  });

  it('passes on the WhatsApp error message', async () => {
    reply = { status: 400, body: { error: { message: 'Template name does not exist in the translation', code: 132001 } } };
    await expect(whatsappSender(settings({ WHATSAPP_DRIVER: 'meta' }))!('0771234567', 'x')).rejects.toMatchObject({
      permanent: true,
      message: 'WhatsApp answered 400: Template name does not exist in the translation',
    });
  });

  it('flattens text for template parameters', () => {
    expect(templateText('  a\n\n  b\tc      d ')).toBe('a b c   d');
  });
});
