import { Fragment } from "react";
import { DateText } from "@/components/common/date-text";
import { MoneyText } from "@/components/common/money-text";
import { PhotoStrip } from "@/components/common/photo-strip";
import { StatusBadge } from "@/components/common/status-badge";
import type { InspectionDetail } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/utils/date";
import { isIssue, signatureState, INSPECTION_TYPE_LABELS } from "../lib/inspections";
import { CONDITION_LABELS, groupByCategory } from "../lib/inventory";

/** On screen, read-only: every line of the inspection, a card each on phones and a table from md. */
export function InspectionLinesView({ inspection }: { inspection: InspectionDetail }) {
  const moveOut = inspection.type === "MOVE_OUT";
  const groups = groupByCategory(inspection.lines);
  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.category} aria-label={group.label}>
          <h3 className="mb-2 text-sm font-semibold text-navy-800">{group.label}</h3>
          <ul className="space-y-2 md:hidden">
            {group.items.map((line) => (
              <li
                key={line.id}
                className={`rounded-2xl border bg-card p-3 ${isIssue(line) ? "border-l-4 border-l-danger" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold break-words">{line.itemName}</p>
                  <StatusBadge status={line.condition} className="shrink-0" />
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Found {line.quantityFound} of {line.quantityExpected}
                </p>
                {line.remarks && <p className="mt-1 text-xs break-words">{line.remarks}</p>}
                {line.photos.length > 0 && <PhotoStrip photos={line.photos} className="mt-2" />}
                {moveOut && line.deductionCents > 0 && (
                  <p className="mt-2 text-sm font-semibold text-danger-strong">
                    Deduction <MoneyText cents={line.deductionCents} />
                  </p>
                )}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-hidden rounded-2xl border bg-card md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Item</th>
                  <th className="px-4 py-2.5 font-medium">Found</th>
                  <th className="px-4 py-2.5 font-medium">Condition</th>
                  <th className="px-4 py-2.5 font-medium">Remarks</th>
                  <th className="px-4 py-2.5 font-medium">Photos</th>
                  {moveOut && <th className="px-4 py-2.5 text-right font-medium">Deduction</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {group.items.map((line) => (
                  <tr key={line.id} className={isIssue(line) ? "bg-danger-soft/30" : undefined}>
                    <td className="px-4 py-3 font-medium">{line.itemName}</td>
                    <td className="tabular px-4 py-3">
                      {line.quantityFound} of {line.quantityExpected}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={line.condition} />
                    </td>
                    <td className="max-w-56 px-4 py-3 break-words text-muted-foreground">
                      {line.remarks ?? "-"}
                    </td>
                    <td className="px-4 py-3">
                      {line.photos.length > 0 ? (
                        <PhotoStrip photos={line.photos} />
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                    {moveOut && (
                      <td className="px-4 py-3 text-right">
                        <MoneyText cents={line.deductionCents} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * The printable form. Hidden on screen, shown by the print stylesheet. Plain table, black on
 * white, signatures drawn as images (or blank signature lines when still unsigned).
 */
export function InspectionSheet({ inspection }: { inspection: InspectionDetail }) {
  const moveOut = inspection.type === "MOVE_OUT";
  const { tenant, manager } = signatureState(inspection.signatures);
  const groups = groupByCategory(inspection.lines);
  const cols = moveOut ? 6 : 5;
  return (
    <article className="hidden text-[11pt] text-black print:block">
      <header className="mb-4 border-b-2 border-black pb-2">
        <p className="text-xs tracking-wide uppercase">Rental Management System</p>
        <h1 className="text-xl font-bold">{INSPECTION_TYPE_LABELS[inspection.type]} form</h1>
      </header>
      <dl className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1">
        <div className="flex gap-2">
          <dt className="font-semibold">Unit:</dt>
          <dd>{inspection.unitNo}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-semibold">Tenant:</dt>
          <dd>{inspection.tenantName}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-semibold">Date:</dt>
          <dd>{formatDate(inspection.date)}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-semibold">Inspector:</dt>
          <dd>{inspection.inspectorName}</dd>
        </div>
        {inspection.notes && (
          <div className="col-span-2 flex gap-2">
            <dt className="font-semibold">Notes:</dt>
            <dd>{inspection.notes}</dd>
          </div>
        )}
      </dl>
      <table className="w-full border-collapse text-[10pt]">
        <thead>
          <tr className="bg-gray-200 text-left">
            <th className="border border-black px-2 py-1">Item</th>
            <th className="border border-black px-2 py-1">Expected</th>
            <th className="border border-black px-2 py-1">Found</th>
            <th className="border border-black px-2 py-1">Condition</th>
            <th className="border border-black px-2 py-1">Remarks</th>
            {moveOut && <th className="border border-black px-2 py-1 text-right">Deduction</th>}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group.category}>
              <tr className="bg-gray-100">
                <td colSpan={cols} className="border border-black px-2 py-1 font-semibold">
                  {group.label}
                </td>
              </tr>
              {group.items.map((line) => (
                <tr key={line.id} className="break-inside-avoid">
                  <td className="border border-black px-2 py-1">{line.itemName}</td>
                  <td className="border border-black px-2 py-1">{line.quantityExpected}</td>
                  <td className="border border-black px-2 py-1">{line.quantityFound}</td>
                  <td className="border border-black px-2 py-1">
                    {CONDITION_LABELS[line.condition]}
                  </td>
                  <td className="border border-black px-2 py-1">{line.remarks ?? ""}</td>
                  {moveOut && (
                    <td className="border border-black px-2 py-1 text-right">
                      <MoneyText cents={line.deductionCents} />
                    </td>
                  )}
                </tr>
              ))}
            </Fragment>
          ))}
          {moveOut && (
            <tr className="font-semibold">
              <td colSpan={cols - 1} className="border border-black px-2 py-1 text-right">
                Total deductions
              </td>
              <td className="border border-black px-2 py-1 text-right">
                <MoneyText cents={inspection.totalDeductionCents} />
              </td>
            </tr>
          )}
        </tbody>
      </table>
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
      <p className="mt-6 text-[9pt] text-gray-600">
        Status: {inspection.status.replace("_", " ").toLowerCase()}. Inspection date{" "}
        <DateText value={inspection.date} />.
      </p>
    </article>
  );
}
