import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { IconTile } from "@/components/common/icon-tile";
import { PageHeader } from "@/components/common/page-header";
import { Card } from "@/components/ui/card";
import { REPORTS } from "../lib/reports";

/** The five reports as tappable cards. */
export function ReportsHub() {
  return (
    <>
      <PageHeader
        title="Reports"
        description="Preview a report, then export it as a PDF or an Excel file."
      />
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {REPORTS.map((report) => (
          <li key={report.slug}>
            <Link
              href={`/reports/${report.slug}`}
              className="block rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
            >
              <Card className="flex min-h-24 items-center gap-4 p-4 transition-colors hover:bg-muted/60">
                <IconTile icon={report.icon} tone={report.tone} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-navy-800">{report.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{report.description}</p>
                </div>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
