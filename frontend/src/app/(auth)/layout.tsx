import { Building2, CalendarClock, Wallet, Wrench } from "lucide-react";
import { IconTile } from "@/components/common/icon-tile";
import { Logo } from "@/components/layout/logo";

const HIGHLIGHTS = [
  {
    icon: Wallet,
    tone: "blue",
    title: "Billing and payments",
    text: "Invoices, receipts and penalties in one place",
  },
  {
    icon: Building2,
    tone: "teal",
    title: "Units and leases",
    text: "Occupancy and agreements at a glance",
  },
  {
    icon: Wrench,
    tone: "orange",
    title: "Maintenance",
    text: "Requests tracked from report to resolved",
  },
  {
    icon: CalendarClock,
    tone: "purple",
    title: "Move-out settlements",
    text: "Inspections and deposits, step by step",
  },
] as const;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-navy-800 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-amber-500/15" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 size-96 rounded-full bg-info/20" />
        <Logo theme="light" className="relative" />
        <div className="relative max-w-md">
          <h2 className="text-4xl leading-tight font-bold text-white!">
            Run your housing complex with <span className="text-amber-500">confidence</span>
          </h2>
          <p className="mt-4 text-base text-white/70">
            Rent, tenants, maintenance and settlements, managed from a single dashboard.
          </p>
          <ul className="mt-10 space-y-4">
            {HIGHLIGHTS.map((item) => (
              <li key={item.title} className="flex items-center gap-4">
                <IconTile icon={item.icon} tone={item.tone} />
                <div>
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-sm text-white/60">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/50">RMS placeholder branding</p>
      </aside>
      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <Logo className="mb-8 lg:hidden" />
          {children}
        </div>
      </main>
    </div>
  );
}
