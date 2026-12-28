import Link from "next/link";
import { DateText } from "@/components/common/date-text";
import { InfoList } from "@/components/common/info-list";
import { MoneyText } from "@/components/common/money-text";
import type { Lease } from "@/lib/api/types";

function ordinal(day: number): string {
  const rem = day % 100;
  if (rem >= 11 && rem <= 13) return `${day}th`;
  return `${day}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"}`;
}

/** The agreed terms of a lease as label and value pairs. */
export function LeaseTerms({
  lease,
  showTenantLink = true,
  showUnitLink = true,
}: {
  lease: Lease;
  showTenantLink?: boolean;
  /** Off for roles that cannot open the unit page, so the unit is plain text. */
  showUnitLink?: boolean;
}) {
  return (
    <InfoList
      items={[
        {
          label: "Tenant",
          value: showTenantLink ? (
            <Link href={`/tenants/${lease.tenantId}`} className="text-info hover:underline">
              {lease.tenantName}
            </Link>
          ) : (
            lease.tenantName
          ),
        },
        {
          label: "Unit",
          value: showUnitLink ? (
            <Link href={`/units/${lease.unitId}`} className="text-info hover:underline">
              {lease.unitNo}
            </Link>
          ) : (
            lease.unitNo
          ),
        },
        { label: "Monthly rent", value: <MoneyText cents={lease.monthlyRentCents} /> },
        { label: "Security deposit", value: <MoneyText cents={lease.depositCents} /> },
        { label: "Rent due", value: `${ordinal(lease.dueDay)} of each month` },
        { label: "Initial rent", value: <MoneyText cents={lease.initialRentCents} /> },
        { label: "Start date", value: <DateText value={lease.startDate} /> },
        { label: "End date", value: <DateText value={lease.endDate} /> },
        { label: "Next rent revision", value: <DateText value={lease.nextRevisionDate} /> },
        {
          label: "Annual increase",
          value:
            lease.rentIncreaseBps === null
              ? "Default rate"
              : `${(lease.rentIncreaseBps / 100).toFixed(2)}%`,
        },
        {
          label: "Move out date",
          value: lease.moveOutDate ? <DateText value={lease.moveOutDate} /> : null,
        },
      ]}
    />
  );
}
