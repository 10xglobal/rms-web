import { CheckCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { smsInfo } from "../lib/sms";

/** The message as an email: sender, subject line and body in a mail card. */
export function EmailPreview({ subject, body }: { subject: string; body: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <div className="space-y-1 border-b bg-muted/50 px-4 py-3 text-xs">
        <p>
          <span className="text-muted-foreground">From </span>
          <span className="font-medium">Lakeview Residencies</span>
        </p>
        <p>
          <span className="text-muted-foreground">To </span>
          <span className="font-medium">tenant@example.com</span>
        </p>
        <p className="pt-1 text-sm font-bold">{subject || "(no subject)"}</p>
      </div>
      <div className="min-h-32 px-4 py-4 text-sm leading-6 whitespace-pre-wrap">
        {body || <span className="text-muted-foreground">Nothing to show yet.</span>}
      </div>
      <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">
        Sent by the rental office. Please do not reply to this address.
      </p>
    </div>
  );
}

/** The message as a text bubble, with the character count and how many SMS segments it costs. */
export function SmsPreview({ body }: { body: string }) {
  const info = smsInfo(body);
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-slate-100 p-4">
        <p className="mb-2 text-center text-[11px] text-muted-foreground">Text message</p>
        <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-white px-3.5 py-2.5 text-sm leading-5 whitespace-pre-wrap shadow-sm">
          {body || <span className="text-muted-foreground">Nothing to show yet.</span>}
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Characters" value={info.length} />
        <Stat
          label="Segments"
          value={info.segments}
          tone={info.segments > 2 ? "text-warning-strong" : undefined}
        />
        <Stat label="Per segment" value={info.perSegment} />
      </dl>
      {info.unicode && (
        <p className="rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning-strong">
          This message has characters outside the standard SMS alphabet, so each segment holds only{" "}
          {info.perSegment} characters.
        </p>
      )}
      {info.segments > 1 && (
        <p className="text-xs text-muted-foreground">
          Long messages are split and billed per segment. Shorten the text to send fewer.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border bg-card px-2 py-2">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={cn("tabular text-base font-bold", tone)}>{value}</dd>
    </div>
  );
}

/** The message as a WhatsApp chat bubble. */
export function WhatsappPreview({ body }: { body: string }) {
  return (
    <div className="rounded-2xl bg-[#e7ded3] p-4">
      <p className="mx-auto mb-3 w-fit rounded-lg bg-white/70 px-2.5 py-1 text-[11px] text-slate-600">
        Today
      </p>
      <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-md bg-[#d9fdd3] px-3.5 py-2 text-sm leading-5 shadow-sm">
        <p className="whitespace-pre-wrap">
          {body || <span className="text-slate-500">Nothing to show yet.</span>}
        </p>
        <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-slate-500">
          09:30 <CheckCheck className="size-3.5 text-sky-500" aria-hidden="true" />
        </p>
      </div>
    </div>
  );
}
