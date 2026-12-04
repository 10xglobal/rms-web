"use client";

import { useMemo } from "react";
import { CalendarDays, ScrollText } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { monthLabel } from "@/features/reports/lib/reports";
import { reportsApi } from "@/lib/api";
import { toIsoDate } from "@/lib/utils";
import { useMyLease } from "../hooks/use-portal";
import { monthRange, statementMonths } from "../lib/portal";
import { DownloadButton } from "./download-button";
import { PortalRow } from "./portal-parts";

/** One statement per month of the lease, each a PDF of every charge and payment. */
export function StatementsView() {
  const { lease, isLoading } = useMyLease();
  const months = useMemo(
    () => (lease ? statementMonths(lease.startDate, toIsoDate(new Date())) : []),
    [lease],
  );

  return (
    <>
      <PageHeader
        title="Statements"
        description="Download a monthly statement of your charges and payments."
      />
      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : !lease || months.length === 0 ? (
        <Card>
          <EmptyState
            icon={ScrollText}
            title="No statements yet"
            description="Statements are available once your lease has started."
          />
        </Card>
      ) : (
        <ul className="space-y-2 md:grid md:grid-cols-2 md:gap-3 md:space-y-0 lg:grid-cols-3">
          {months.map((month) => (
            <li key={month}>
              <PortalRow
                icon={CalendarDays}
                tone="blue"
                title={monthLabel(month)}
                subtitle={`Unit ${lease.unitNo}`}
                trailing={
                  <DownloadButton
                    label={`Download ${monthLabel(month)} statement`}
                    load={() =>
                      reportsApi.export("tenant-statement", "pdf", {
                        leaseId: lease.id,
                        ...monthRange(month),
                      })
                    }
                  />
                }
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
