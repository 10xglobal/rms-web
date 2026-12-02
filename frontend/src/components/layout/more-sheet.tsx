"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Download, LogOut } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { IconTile } from "@/components/common/icon-tile";
import { ROLE_LABELS, moreItemsForRole, useAuth } from "@/lib/auth";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { initials } from "./user-menu";

const ROW =
  "flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:bg-muted active:bg-muted";

/** Bottom sheet listing the menu items that do not have a tab, plus account actions. */
export function MoreSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const { canInstall, install } = usePwaInstall();
  if (!user) return null;
  const items = moreItemsForRole(user.role);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3 px-5 pb-3">
          <Avatar className="size-11">
            <AvatarFallback className="text-sm">{initials(user.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 pr-10">
            <SheetTitle className="truncate text-base font-semibold">{user.name}</SheetTitle>
            <SheetDescription className="truncate text-xs">
              {ROLE_LABELS[user.role]} · {user.email}
            </SheetDescription>
          </div>
        </div>
        <nav aria-label="More" className="overflow-y-auto px-3 pb-2">
          <ul className="space-y-0.5">
            {items.map((item) => (
              <li key={item.href}>
                <Link href={item.href ?? "#"} onClick={() => onOpenChange(false)} className={ROW}>
                  <IconTile icon={item.icon} tone={item.tone} variant="soft" />
                  <span className="flex-1 text-sm font-semibold">{item.label}</span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
              </li>
            ))}
            {canInstall && (
              <li>
                <button
                  type="button"
                  className={ROW}
                  onClick={() => {
                    onOpenChange(false);
                    void install();
                  }}
                >
                  <IconTile icon={Download} tone="amber" variant="soft" />
                  <span className="flex-1 text-sm font-semibold">Install app</span>
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                className={ROW}
                onClick={() => {
                  onOpenChange(false);
                  logout();
                  router.replace("/login");
                }}
              >
                <IconTile icon={LogOut} tone="red" variant="soft" />
                <span className="flex-1 text-sm font-semibold text-danger-strong">Sign out</span>
              </button>
            </li>
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
