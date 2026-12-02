import Link from "next/link";
import { FilePlus2, HandCoins, Receipt, Wrench, type LucideIcon } from "lucide-react";
import type { Role } from "@/lib/api/types";
import { IconTile } from "@/components/common/icon-tile";
import type { Tone } from "@/components/ui/tones";

interface QuickAction {
  label: string;
  href: string;
  icon: LucideIcon;
  tone: Tone;
  /** Roles allowed to create this record, from the role matrix in docs/api-contract.md. */
  roles: readonly Role[];
}

const ACTIONS: QuickAction[] = [
  {
    label: "Record Payment",
    href: "/billing/payments?new=1",
    icon: HandCoins,
    tone: "blue",
    roles: ["SUPER_ADMIN", "ACCOUNTANT"],
  },
  {
    label: "New Lease",
    href: "/leases?new=1",
    icon: FilePlus2,
    tone: "teal",
    roles: ["SUPER_ADMIN", "MANAGER"],
  },
  {
    label: "New Maintenance Job",
    href: "/maintenance?new=1",
    icon: Wrench,
    tone: "orange",
    roles: ["SUPER_ADMIN", "MANAGER"],
  },
  {
    label: "Add Expense",
    href: "/expenses?new=1",
    icon: Receipt,
    tone: "purple",
    roles: ["SUPER_ADMIN", "ACCOUNTANT"],
  },
];

/** Shortcut tiles to the create flows the signed-in role is allowed to use. */
export function QuickActions({ role }: { role: Role }) {
  const actions = ACTIONS.filter((a) => a.roles.includes(role));
  if (actions.length === 0) return null;

  return (
    <nav aria-label="Quick actions" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {actions.map((a) => (
        <Link
          key={a.label}
          href={a.href}
          className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-soft transition-colors outline-none hover:border-info/40 hover:bg-info-soft/40 focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:p-4"
        >
          <IconTile icon={a.icon} tone={a.tone} />
          <span className="text-sm font-semibold text-navy-800">{a.label}</span>
        </Link>
      ))}
    </nav>
  );
}
