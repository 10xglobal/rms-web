import { normalizePhone } from '../common/validation/validators';
import type { Env } from '../config/env';

/** What the provider said. `delivered` only when the provider confirms the handset got it. */
export interface TextResult {
  delivered: boolean;
  providerId?: string;
}

/** A provider error worth retrying (network, 5xx, rate limit) versus one that never will work. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
  ) {
    super(message);
  }
}

export type TextSettings = Pick<
  Env,
  | 'SMS_DRIVER'
  | 'NOTIFYLK_BASE_URL'
  | 'NOTIFYLK_USER_ID'
  | 'NOTIFYLK_API_KEY'
  | 'NOTIFYLK_SENDER_ID'
  | 'TWILIO_BASE_URL'
  | 'TWILIO_ACCOUNT_SID'
  | 'TWILIO_AUTH_TOKEN'
  | 'TWILIO_FROM'
  | 'WHATSAPP_DRIVER'
  | 'WHATSAPP_BASE_URL'
  | 'WHATSAPP_API_VERSION'
  | 'WHATSAPP_PHONE_NUMBER_ID'
  | 'WHATSAPP_ACCESS_TOKEN'
  | 'WHATSAPP_TEMPLATE'
  | 'WHATSAPP_TEMPLATE_LANGUAGE'
>;

const TIMEOUT_MS = 15_000;
/** Sri Lanka, for numbers typed in the local 0XX format. */
const DEFAULT_COUNTRY = '94';

/**
 * A stored phone number in E.164 without the plus (94771234567). Local numbers (0 and 9 digits) are
 * Sri Lankan. Throws a permanent error for anything else, so the row fails at once with the reason.
 */
export function internationalNumber(phone: string): string {
  const clean = normalizePhone(phone);
  if (/^0\d{9}$/.test(clean)) return `${DEFAULT_COUNTRY}${clean.slice(1)}`;
  if (/^\+\d{9,15}$/.test(clean)) return clean.slice(1);
  throw new ProviderError(`Not a valid phone number: ${phone}`, true);
}

/** WhatsApp template parameters may not hold new lines, tabs or more than 4 spaces in a row. */
export function templateText(body: string): string {
  return body.replace(/\s*\n+\s*/g, ' ').replace(/\t/g, ' ').replace(/ {4,}/g, '   ').trim();
}

/**
 * The parts of a fetch reply used here. Typed locally because Vercel's build checks this file with a
 * global `Response` type that lacks `ok` and `status`, so naming the global type breaks that build.
 */
interface HttpReply {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}

async function call(url: string, init: RequestInit, provider: string): Promise<unknown> {
  let res: HttpReply;
  try {
    // Held as unknown first: the global fetch type differs between builds (see HttpReply).
    const reply: unknown = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    res = reply as HttpReply;
  } catch (error) {
    throw new ProviderError(`${provider} not reachable: ${error instanceof Error ? error.message : String(error)}`, false);
  }
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // Some errors come back as plain text, keep it as is.
  }
  if (!res.ok) {
    // 4xx (except throttling) means the request itself is wrong: retrying cannot help.
    const permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
    throw new ProviderError(`${provider} answered ${res.status}: ${describe(body)}`, permanent);
  }
  return body;
}

function describe(body: unknown): string {
  if (body && typeof body === 'object') {
    const value = body as { message?: unknown; error?: { message?: unknown }; errors?: unknown };
    if (typeof value.error?.message === 'string') return value.error.message;
    if (typeof value.message === 'string') return value.message;
    if (value.errors) return JSON.stringify(value.errors);
  }
  return (typeof body === 'string' ? body : JSON.stringify(body)).slice(0, 300);
}

/** Notify.lk, a Sri Lankan SMS gateway: https://app.notify.lk/api/v1/send */
async function notifyLk(s: TextSettings, to: string, body: string): Promise<TextResult> {
  const params = new URLSearchParams({
    user_id: s.NOTIFYLK_USER_ID ?? '',
    api_key: s.NOTIFYLK_API_KEY ?? '',
    sender_id: s.NOTIFYLK_SENDER_ID,
    to: internationalNumber(to),
    message: body,
  });
  const res = (await call(`${s.NOTIFYLK_BASE_URL}/send`, { method: 'POST', body: params }, 'Notify.lk')) as { status?: string } | null;
  if (res?.status !== 'success') throw new ProviderError(`Notify.lk refused the message: ${describe(res)}`, true);
  return { delivered: false };
}

/** Twilio Programmable Messaging. */
async function twilio(s: TextSettings, to: string, body: string): Promise<TextResult> {
  const sid = s.TWILIO_ACCOUNT_SID ?? '';
  const auth = Buffer.from(`${sid}:${s.TWILIO_AUTH_TOKEN ?? ''}`).toString('base64');
  const res = (await call(
    `${s.TWILIO_BASE_URL}/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}` },
      body: new URLSearchParams({ To: `+${internationalNumber(to)}`, From: s.TWILIO_FROM ?? '', Body: body }),
    },
    'Twilio',
  )) as { sid?: string };
  return { delivered: false, providerId: res.sid };
}

/**
 * WhatsApp Cloud API (Meta). A business may only start a conversation with an approved template,
 * so every message goes out as WHATSAPP_TEMPLATE with the rendered text as its one body parameter.
 * The client approves that template once in Meta Business Manager (see .env.example).
 */
async function whatsappCloud(s: TextSettings, to: string, body: string): Promise<TextResult> {
  const res = (await call(
    `${s.WHATSAPP_BASE_URL}/${s.WHATSAPP_API_VERSION}/${encodeURIComponent(s.WHATSAPP_PHONE_NUMBER_ID ?? '')}/messages`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.WHATSAPP_ACCESS_TOKEN ?? ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: internationalNumber(to),
        type: 'template',
        template: {
          name: s.WHATSAPP_TEMPLATE,
          language: { code: s.WHATSAPP_TEMPLATE_LANGUAGE },
          components: [{ type: 'body', parameters: [{ type: 'text', text: templateText(body) }] }],
        },
      }),
    },
    'WhatsApp',
  )) as { messages?: { id?: string }[] };
  return { delivered: false, providerId: res.messages?.[0]?.id };
}

/** Sends one SMS with the configured driver. `null` means the log driver: nothing leaves the server. */
export function smsSender(s: TextSettings): ((to: string, body: string) => Promise<TextResult>) | null {
  switch (s.SMS_DRIVER) {
    case 'notifylk':
      return (to, body) => notifyLk(s, to, body);
    case 'twilio':
      return (to, body) => twilio(s, to, body);
    case 'log':
      return null;
  }
}

export function whatsappSender(s: TextSettings): ((to: string, body: string) => Promise<TextResult>) | null {
  return s.WHATSAPP_DRIVER === 'meta' ? (to, body) => whatsappCloud(s, to, body) : null;
}
