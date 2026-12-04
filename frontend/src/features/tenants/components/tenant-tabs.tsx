"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, FilePlus2, FileText, Loader2 } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "@/lib/toast";
import { DataTable } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { InfoList } from "@/components/common/info-list";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ALL_ROWS,
  errorMessage,
  reportsApi,
  saveFile,
  type Id,
  type Invoice,
  type Lease,
  type Notification,
  type NotificationChannel,
  type Payment,
  type PaymentMethod,
  type Tenant,
} from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { useInvoices } from "@/features/billing/hooks/use-invoices";
import { usePayments } from "@/features/billing/hooks/use-payments";
import { AgreementsPanel } from "@/features/leases/components/agreements-panel";
import { LedgerEntriesTable } from "@/features/leases/components/ledger-table";
import { leaseColumns } from "@/features/leases/components/leases-table";
import { useLeases } from "@/features/leases/hooks/use-leases";
import { useNotifications } from "@/features/notifications/hooks/use-notifications";
import { useTenantStatement } from "@/features/reports/hooks/use-reports";
import { ID_TYPE_LABELS } from "../schemas/tenant";

export function ProfileTab({ tenant }: { tenant: Tenant }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title="Personal details">
        <InfoList
          className="md:grid-cols-2"
          items={[
            { label: "Full name", value: tenant.fullName },
            { label: ID_TYPE_LABELS[tenant.idType], value: tenant.idNumber },
            { label: "Status", value: <StatusBadge status={tenant.status} /> },
            {
              label: "Current unit",
              value: tenant.currentUnitNo ?? "No unit",
            },
            { label: "Address", value: tenant.address },
            { label: "Added on", value: <DateText value={tenant.createdAt} /> },
          ]}
        />
      </SectionCard>
      <SectionCard title="Contact">
        <InfoList
          className="md:grid-cols-2"
          items={[
            {
              label: "Phone",
              value: (
                <a href={`tel:${tenant.phone.replace(/\s/g, "")}`} className="text-info">
                  {tenant.phone}
                </a>
              ),
            },
            {
              label: "Email",
              value: (
                <a href={`mailto:${tenant.email}`} className="text-info">
                  {tenant.email}
                </a>
              ),
            },
            { label: "WhatsApp", value: tenant.whatsapp },
          ]}
        />
      </SectionCard>
      <SectionCard title="Emergency contact" className="lg:col-span-2">
        <InfoList
          items={[
            { label: "Name", value: tenant.emergencyContact.name },
            { label: "Relationship", value: tenant.emergencyContact.relationship },
            {
              label: "Phone",
              value: (
                <a
                  href={`tel:${tenant.emergencyContact.phone.replace(/\s/g, "")}`}
                  className="text-info"
                >
                  {tenant.emergencyContact.phone}
                </a>
              ),
            },
          ]}
        />
      </SectionCard>
    </div>
  );
}

const leaseTabColumns = leaseColumns({ showTenant: false });

export function LeasesTab({ tenant, canWrite }: { tenant: Tenant; canWrite: boolean }) {
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useLeases({ ...ALL_ROWS, tenantId: tenant.id });
  return (
    <DataTable
      columns={leaseTabColumns}
      data={data?.items ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      searchPlaceholder="Search leases"
      onRowClick={(lease) => router.push(`/leases/${lease.id}`)}
      emptyTitle="No leases yet"
      emptyDescription="Leases for this tenant appear here."
      toolbarActions={
        canWrite && (
          <Button asChild variant="outline" className="hidden md:inline-flex">
            <Link href={`/leases?new=1&tenantId=${tenant.id}`}>
              <FilePlus2 /> New lease
            </Link>
          </Button>
        )
      }
    />
  );
}

const invoiceColumns: ColumnDef<Invoice, unknown>[] = [
  {
    accessorKey: "number",
    header: "Invoice",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.number}</span>,
  },
  { accessorKey: "description", header: "Description", meta: { card: "subtitle" } },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "dueDate",
    header: "Due date",
    cell: ({ row }) => <DateText value={row.original.dueDate} />,
  },
  {
    accessorKey: "amountCents",
    header: "Amount",
    cell: ({ row }) => <MoneyText cents={row.original.amountCents} />,
  },
  {
    accessorKey: "balanceCents",
    header: "Balance",
    cell: ({ row }) => <MoneyText cents={row.original.balanceCents} />,
  },
];

export function InvoicesTab({ tenantId }: { tenantId: Id }) {
  const { data, isLoading, isError, refetch } = useInvoices({
    ...ALL_ROWS,
    tenantId,
    sort: "-dueDate",
  });
  return (
    <DataTable
      columns={invoiceColumns}
      data={data?.items ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      searchPlaceholder="Search invoices"
      emptyTitle="No invoices"
      emptyDescription="Rent and other invoices for this tenant appear here."
      filters={[
        {
          columnId: "status",
          label: "Status",
          options: [
            { label: "Sent", value: "SENT" },
            { label: "Partly paid", value: "PARTLY_PAID" },
            { label: "Paid", value: "PAID" },
            { label: "Overdue", value: "OVERDUE" },
            { label: "Void", value: "VOID" },
          ],
        },
      ]}
    />
  );
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  CARD: "Card",
  DEPOSIT_ADJUSTMENT: "Deposit adjustment",
};

const paymentColumns: ColumnDef<Payment, unknown>[] = [
  {
    accessorKey: "amountCents",
    header: "Amount",
    enableHiding: false,
    cell: ({ row }) => <MoneyText cents={row.original.amountCents} className="font-semibold" />,
  },
  {
    accessorKey: "paidAt",
    header: "Paid on",
    cell: ({ row }) => <DateText value={row.original.paidAt} />,
    meta: { card: "subtitle" },
  },
  {
    accessorKey: "method",
    header: "Method",
    cell: ({ row }) => METHOD_LABELS[row.original.method],
  },
  { accessorKey: "unitNo", header: "Unit" },
  {
    accessorKey: "reference",
    header: "Reference",
    cell: ({ row }) => row.original.reference ?? "-",
  },
];

export function PaymentsTab({ tenantId }: { tenantId: Id }) {
  const { data, isLoading, isError, refetch } = usePayments({
    ...ALL_ROWS,
    tenantId,
    sort: "-paidAt",
  });
  return (
    <DataTable
      columns={paymentColumns}
      data={data?.items ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      searchPlaceholder="Search payments"
      emptyTitle="No payments"
      emptyDescription="Payments recorded for this tenant appear here."
    />
  );
}

export function StatementsTab({ leases }: { leases: Lease[] }) {
  const [leaseId, setLeaseId] = useState<Id>(leases[0]?.id ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [downloading, setDownloading] = useState(false);
  const query = useMemo(
    () => (leaseId ? { leaseId, ...(from ? { from } : {}), ...(to ? { to } : {}) } : null),
    [leaseId, from, to],
  );
  const statement = useTenantStatement(query);

  async function downloadPdf() {
    if (!query) return;
    setDownloading(true);
    try {
      saveFile(await reportsApi.export("tenant-statement", "pdf", query));
    } catch (error) {
      toast.error("Could not save", errorMessage(error));
    } finally {
      setDownloading(false);
    }
  }

  if (leases.length === 0) {
    return (
      <SectionCard>
        <EmptyState
          icon={FileText}
          title="No statements yet"
          description="A statement is available once the tenant has a lease."
        />
      </SectionCard>
    );
  }

  const data = statement.data;
  return (
    <div className="space-y-4">
      <SectionCard>
        <div className="grid gap-3 md:grid-cols-4 md:items-end">
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="statement-lease">Lease</Label>
            <NativeSelect
              id="statement-lease"
              value={leaseId}
              onChange={(e) => setLeaseId(e.target.value)}
            >
              {leases.map((lease) => (
                <option key={lease.id} value={lease.id}>
                  Unit {lease.unitNo}, {formatDate(lease.startDate)} to {formatDate(lease.endDate)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid grid-cols-2 gap-3 md:col-span-2">
            <div className="space-y-1.5">
              <Label htmlFor="statement-from">From</Label>
              <Input
                id="statement-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="statement-to">To</Label>
              <Input
                id="statement-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {data
              ? `Showing ${formatDate(data.from)} to ${formatDate(data.to)}`
              : "Leave the dates empty for the last 12 months."}
          </p>
          <Button
            variant="outline"
            onClick={() => void downloadPdf()}
            disabled={downloading || !query}
          >
            {downloading ? <Loader2 className="animate-spin" /> : <Download />}
            PDF
          </Button>
        </div>
      </SectionCard>

      {statement.isLoading || !data ? (
        <Skeleton className="h-40 w-full rounded-2xl" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <KpiCard
              label="Opening balance"
              value={<MoneyText cents={data.openingBalanceCents} />}
              tone="slate"
            />
            <KpiCard
              label="Charges"
              value={<MoneyText cents={data.totalChargesCents} />}
              tone="blue"
            />
            <KpiCard
              label="Payments"
              value={<MoneyText cents={data.totalPaymentsCents} />}
              tone="green"
            />
            <KpiCard
              label="Closing balance"
              value={<MoneyText cents={data.closingBalanceCents} highlightNegative />}
              tone={data.closingBalanceCents > 0 ? "red" : "green"}
            />
          </div>
          <LedgerEntriesTable entries={data.entries} />
        </>
      )}
    </div>
  );
}

export function DocumentsTab({ leases, canWrite }: { leases: Lease[]; canWrite: boolean }) {
  if (leases.length === 0) {
    return (
      <SectionCard>
        <EmptyState
          icon={FileText}
          title="No documents"
          description="Signed lease agreements appear here once the tenant has a lease."
        />
      </SectionCard>
    );
  }
  return (
    <div className="space-y-4">
      {leases.map((lease) => (
        <SectionCard
          key={lease.id}
          title={`Unit ${lease.unitNo}`}
          action={
            <Link href={`/leases/${lease.id}`} className="text-sm font-medium text-info">
              View lease
            </Link>
          }
        >
          <p className="-mt-2 mb-3 text-xs text-muted-foreground">
            {formatDate(lease.startDate)} to {formatDate(lease.endDate)}
          </p>
          <AgreementsPanel leaseId={lease.id} canUpload={canWrite} bare />
        </SectionCard>
      ))}
    </div>
  );
}

const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  EMAIL: "Email",
  SMS: "SMS",
  WHATSAPP: "WhatsApp",
  IN_APP: "In app",
};

const notificationColumns: ColumnDef<Notification, unknown>[] = [
  {
    accessorKey: "subject",
    header: "Message",
    enableHiding: false,
    cell: ({ row }) => <span className="font-semibold">{row.original.subject}</span>,
  },
  {
    accessorKey: "createdAt",
    header: "Date",
    cell: ({ row }) => <DateText value={row.original.createdAt} withTime />,
    meta: { card: "subtitle" },
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "channel",
    header: "Channel",
    cell: ({ row }) => <Badge tone="blue">{CHANNEL_LABELS[row.original.channel]}</Badge>,
  },
  { accessorKey: "recipient", header: "Sent to" },
  {
    accessorKey: "failureReason",
    header: "Note",
    cell: ({ row }) =>
      row.original.failureReason ? (
        <span className="text-danger-strong">{row.original.failureReason}</span>
      ) : (
        "-"
      ),
    meta: { card: "hide" },
  },
];

export function NotificationsTab({ tenantId }: { tenantId: Id }) {
  const { data, isLoading, isError, refetch } = useNotifications({
    ...ALL_ROWS,
    tenantId,
    sort: "-createdAt",
  });
  return (
    <DataTable
      columns={notificationColumns}
      data={data?.items ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      searchPlaceholder="Search messages"
      emptyTitle="No messages sent"
      emptyDescription="Reminders, receipts and notices sent to this tenant are logged here."
      filters={[
        {
          columnId: "channel",
          label: "Channel",
          options: [
            { label: "Email", value: "EMAIL" },
            { label: "SMS", value: "SMS" },
            { label: "WhatsApp", value: "WHATSAPP" },
            { label: "In app", value: "IN_APP" },
          ],
        },
        {
          columnId: "status",
          label: "Status",
          options: [
            { label: "Sent", value: "SENT" },
            { label: "Delivered", value: "DELIVERED" },
            { label: "Failed", value: "FAILED" },
            { label: "Queued", value: "QUEUED" },
            { label: "Read", value: "READ" },
          ],
        },
      ]}
    />
  );
}
