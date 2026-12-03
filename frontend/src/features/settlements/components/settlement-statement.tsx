import { MoneyText } from "@/components/common/money-text";
import type { SettlementDetail } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/utils/date";
import { signatureState } from "@/features/inventory/lib/inspections";
import { breakdownRows, describeOutcome } from "../lib/settlement";

/**
 * The printable final settlement statement. Hidden on screen and shown by the print stylesheet,
 * black on white with a plain table, so it prints cleanly on any printer.
 */
export function SettlementStatement({ settlement }: { settlement: SettlementDetail }) {
  const rows = breakdownRows(settlement);
  const outcome = describeOutcome(settlement.refundCents);
  const { tenant, manager } = signatureState(settlement.signatures);
  return (
    <article className="hidden text-[11pt] text-black print:block">
      <header className="mb-4 border-b-2 border-black pb-2">
        <p className="text-xs tracking-wide uppercase">Rental Management System</p>
        <h1 className="text-xl font-bold">Final deposit settlement statement</h1>
      </header>
      <dl className="mb-5 grid grid-cols-2 gap-x-6 gap-y-1">
        <div className="flex gap-2">
          <dt className="font-semibold">Unit:</dt>
          <dd>{settlement.unitNo}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-semibold">Tenant:</dt>
          <dd>{settlement.tenantName}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-semibold">Prepared:</dt>
          <dd>{formatDate(settlement.createdAt)}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-semibold">Status:</dt>
          <dd>{settlement.status.replace("_", " ").toLowerCase()}</dd>
        </div>
      </dl>
      <table className="w-full border-collapse">
        <tbody>
          {rows.slice(0, -1).map((row) => (
            <tr key={row.key}>
              <td className="border border-black px-3 py-1.5">
                {row.kind === "minus" ? `Less: ${row.label.toLowerCase()}` : row.label}
              </td>
              <td className="border border-black px-3 py-1.5 text-right">
                {row.kind === "minus" && row.cents > 0 ? "(" : ""}
                <MoneyText cents={row.cents} />
                {row.kind === "minus" && row.cents > 0 ? ")" : ""}
              </td>
            </tr>
          ))}
          <tr className="bg-gray-200 font-bold">
            <td className="border border-black px-3 py-2">{outcome.label}</td>
            <td className="border border-black px-3 py-2 text-right">
              <MoneyText cents={outcome.amountCents} />
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-3 text-sm">
        Deposit held, less outstanding rent, late penalties, maintenance charges and damage charges.
        {outcome.outcome === "BALANCE_DUE"
          ? " The balance due is payable by the tenant."
          : outcome.outcome === "REFUND"
            ? " The refund is payable to the tenant."
            : ""}
      </p>
      {settlement.approvedAt && (
        <p className="mt-3 text-sm">
          Approved by {settlement.approvedByName} on {formatDateTime(settlement.approvedAt)}.
        </p>
      )}
      <div className="mt-8 grid break-inside-avoid grid-cols-2 gap-8">
        {(
          [
            ["Tenant", tenant],
            ["Manager", manager],
          ] as const
        ).map(([label, signature]) => (
          <div key={label}>
            <div className="flex h-20 items-end border-b border-black">
              {signature && (
                // eslint-disable-next-line @next/next/no-img-element -- drawn data url, printed as is
                <img
                  src={signature.image.url}
                  alt={`${label} signature`}
                  className="max-h-full max-w-full object-contain"
                />
              )}
            </div>
            <p className="mt-1 text-xs">
              {label}
              {signature ? `: ${signature.signerName}, ${formatDateTime(signature.signedAt)}` : ""}
            </p>
          </div>
        ))}
      </div>
    </article>
  );
}
