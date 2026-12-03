"use client";

import { notFound } from "next/navigation";
import { isReportSlug } from "../lib/reports";
import { ArrearsReport } from "./arrears-report";
import { IncomeExpenseReport } from "./income-expense-report";
import { OccupancyReport } from "./occupancy-report";
import { ProfitLossReport } from "./profit-loss-report";
import { TenantStatementReport } from "./tenant-statement-report";

export function ReportPage({ slug }: { slug: string }) {
  if (!isReportSlug(slug)) notFound();
  switch (slug) {
    case "tenant-statement":
      return <TenantStatementReport />;
    case "income-expense":
      return <IncomeExpenseReport />;
    case "profit-loss":
      return <ProfitLossReport />;
    case "outstanding":
      return <ArrearsReport />;
    case "occupancy":
      return <OccupancyReport />;
  }
}
