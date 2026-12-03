"use client";

import { Suspense } from "react";
import { PageHeader } from "@/components/common/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTabParam } from "@/hooks/use-tab-param";
import { useAuth } from "@/lib/auth";
import { DeliveryLog } from "./delivery-log";
import { InboxList } from "./inbox-list";
import { ReminderScheduleForm } from "./reminder-schedule";
import { TemplateManager } from "./template-manager";

const TABS = ["log", "templates", "schedule"] as const;

function StaffView() {
  const [tab, setTab] = useTabParam(TABS);
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="log">Delivery log</TabsTrigger>
        <TabsTrigger value="templates">Templates</TabsTrigger>
        <TabsTrigger value="schedule">Schedule</TabsTrigger>
      </TabsList>
      <TabsContent value="log" className="pt-4">
        <DeliveryLog />
      </TabsContent>
      <TabsContent value="templates" className="pt-4">
        <TemplateManager />
      </TabsContent>
      <TabsContent value="schedule" className="pt-4">
        <ReminderScheduleForm />
      </TabsContent>
    </Tabs>
  );
}

/** Staff see the delivery log, templates and schedule. Everyone else sees only their own alerts. */
export function NotificationsView() {
  const { user } = useAuth();
  const staff =
    user?.role === "SUPER_ADMIN" || user?.role === "MANAGER" || user?.role === "ACCOUNTANT";
  return (
    <>
      <PageHeader
        title="Notifications"
        description={
          staff
            ? "Messages sent to tenants and how they are worded."
            : "Alerts and updates for you."
        }
      />
      {staff ? (
        <Suspense fallback={null}>
          <StaffView />
        </Suspense>
      ) : (
        <InboxList />
      )}
    </>
  );
}
