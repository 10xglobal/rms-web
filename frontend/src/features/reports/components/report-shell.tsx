"use client";

import { useState, type ReactNode } from "react";
import { FileText, Loader2, SlidersHorizontal, Table2 } from "lucide-react";
import { BackLink } from "@/components/common/back-link";
import { StickyActionBar } from "@/components/common/fab";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { errorMessage, type ExportFormat } from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";
import { toast } from "@/lib/toast";
import { useExportReport } from "../hooks/use-reports";
import { EXPORT_LABELS, REPORT_API_NAME, type ReportDefinition } from "../lib/reports";

type FileFormat = Exclude<ExportFormat, "json">;

export interface ReportShellProps {
  report: ReportDefinition;
  /** Short text for the filter button on phones, such as "Nov 2026". */
  filterSummary: string;
  /** Renders the filter controls. Called twice (inline from md, in the sheet on phones). */
  renderFilters: (idPrefix: string) => ReactNode;
  /** Query sent to the export endpoint, null while the filters are incomplete. */
  exportQuery: object | null;
  children: ReactNode;
}

const FORMAT_ICONS = { pdf: FileText, xlsx: Table2 } as const;

/**
 * Frame shared by every report: title, filters (bottom sheet on phones, inline from md), the
 * preview, and the PDF and Excel export buttons (sticky bar on phones, header from md).
 */
export function ReportShell({
  report,
  filterSummary,
  renderFilters,
  exportQuery,
  children,
}: ReportShellProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busy, setBusy] = useState<FileFormat | null>(null);
  const invalidate = useInvalidate();
  const exporter = useExportReport();

  async function run(format: FileFormat) {
    if (!exportQuery) return;
    setBusy(format);
    try {
      await exporter.mutateAsync({
        report: REPORT_API_NAME[report.slug],
        format,
        query: exportQuery,
      });
      toast.success(
        `${EXPORT_LABELS[format]} exported`,
        `${report.title} was saved to your downloads.`,
      );
    } catch (error) {
      toast.error("Export failed", errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  const buttons = (["pdf", "xlsx"] as const).map((format) => {
    const Icon = FORMAT_ICONS[format];
    return (
      <Button
        key={format}
        type="button"
        variant={format === "pdf" ? "default" : "outline"}
        disabled={!exportQuery || busy !== null}
        onClick={() => run(format)}
      >
        {busy === format ? <Loader2 className="animate-spin" /> : <Icon />}
        Export {EXPORT_LABELS[format]}
      </Button>
    );
  });

  return (
    <PullToRefresh onRefresh={() => invalidate("reports")}>
      <BackLink href="/reports" label="Reports" />
      <PageHeader
        title={report.title}
        description={report.description}
        actions={<div className="hidden gap-2 md:flex">{buttons}</div>}
      />

      {/* Filters: a button that opens a bottom sheet on phones, an inline card from md. */}
      <Button
        type="button"
        variant="outline"
        className="mb-4 w-full justify-between md:hidden"
        onClick={() => setSheetOpen(true)}
      >
        <span className="flex items-center gap-2">
          <SlidersHorizontal className="size-4" /> Filters
        </span>
        <span className="truncate text-xs font-normal text-muted-foreground">{filterSummary}</span>
      </Button>
      <Card className="mb-4 hidden p-4 md:block md:p-5">
        <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-4">{renderFilters("inline")}</div>
      </Card>
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="bottom" className="md:hidden">
          <div className="px-5 pb-3">
            <SheetTitle className="text-lg font-semibold">Filters</SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Choose what the report covers.
            </SheetDescription>
          </div>
          <div className="space-y-4 overflow-y-auto px-5 pb-2">{renderFilters("sheet")}</div>
          <div className="px-5 pt-4 pb-3">
            <Button className="w-full" onClick={() => setSheetOpen(false)}>
              Show report
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <div className="space-y-4">{children}</div>

      <StickyActionBar className="mt-4 md:hidden">
        {buttons.map((button, i) => (
          <span key={i} className="contents">
            {button}
          </span>
        ))}
      </StickyActionBar>
    </PullToRefresh>
  );
}
