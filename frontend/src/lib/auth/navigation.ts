import {
  BadgeDollarSign,
  BarChart3,
  BookOpen,
  Bell,
  Building2,
  ClipboardCheck,
  FileSignature,
  FileText,
  FolderOpen,
  Handshake,
  Landmark,
  LayoutDashboard,
  PenLine,
  Receipt,
  ReceiptText,
  ScrollText,
  Settings,
  ShieldAlert,
  TrendingUp,
  UserCircle,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/api/types";
import type { Tone } from "@/components/ui/tones";

export interface NavItem {
  label: string;
  /** Items with children are collapsible groups and have no page of their own. */
  href?: string;
  icon: LucideIcon;
  tone: Tone;
  /** Roles that can see the item and open its page. */
  roles: readonly Role[];
  children?: NavItem[];
}

const ADMIN: Role[] = ["SUPER_ADMIN", "MANAGER"];
const ALL: Role[] = ["SUPER_ADMIN", "MANAGER", "ACCOUNTANT", "MAINTENANCE", "TENANT"];

/**
 * Single source of truth for the sidebar, breadcrumbs and route guarding.
 * Each category keeps one colour everywhere (billing blue, maintenance orange,
 * inventory purple, and so on).
 */
export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, tone: "blue", roles: ALL },
  {
    label: "Units",
    href: "/units",
    icon: Building2,
    tone: "teal",
    roles: [...ADMIN, "ACCOUNTANT", "MAINTENANCE"],
  },
  {
    label: "Tenants",
    href: "/tenants",
    icon: Users,
    tone: "purple",
    roles: [...ADMIN, "ACCOUNTANT"],
  },
  {
    label: "Leases",
    href: "/leases",
    icon: FileSignature,
    tone: "navy",
    roles: [...ADMIN, "ACCOUNTANT", "TENANT"],
  },
  {
    label: "Billing",
    icon: Wallet,
    tone: "blue",
    roles: [...ADMIN, "ACCOUNTANT", "TENANT"],
    children: [
      {
        label: "Invoices",
        href: "/billing/invoices",
        icon: FileText,
        tone: "blue",
        roles: [...ADMIN, "ACCOUNTANT", "TENANT"],
      },
      {
        label: "Payments",
        href: "/billing/payments",
        icon: BadgeDollarSign,
        tone: "green",
        roles: [...ADMIN, "ACCOUNTANT", "TENANT"],
      },
      {
        label: "Receipts",
        href: "/billing/receipts",
        icon: ReceiptText,
        tone: "teal",
        roles: [...ADMIN, "ACCOUNTANT", "TENANT"],
      },
      {
        label: "Tenant Ledger",
        href: "/billing/ledger",
        icon: BookOpen,
        tone: "navy",
        roles: [...ADMIN, "ACCOUNTANT", "TENANT"],
      },
      {
        label: "Rent Revisions",
        href: "/billing/rent-revisions",
        icon: TrendingUp,
        tone: "amber",
        roles: [...ADMIN, "ACCOUNTANT"],
      },
    ],
  },
  {
    label: "Penalties",
    href: "/penalties",
    icon: ShieldAlert,
    tone: "red",
    roles: [...ADMIN, "ACCOUNTANT", "TENANT"],
  },
  {
    label: "Maintenance",
    href: "/maintenance",
    icon: Wrench,
    tone: "orange",
    roles: [...ADMIN, "ACCOUNTANT", "MAINTENANCE", "TENANT"],
  },
  {
    label: "Expenses",
    href: "/expenses",
    icon: Receipt,
    tone: "pink",
    roles: [...ADMIN, "ACCOUNTANT"],
  },
  {
    label: "Inventory and Inspections",
    href: "/inventory",
    icon: ClipboardCheck,
    tone: "purple",
    roles: [...ADMIN, "ACCOUNTANT", "MAINTENANCE"],
  },
  {
    label: "Settlements",
    href: "/settlements",
    icon: Handshake,
    tone: "green",
    roles: [...ADMIN, "ACCOUNTANT"],
  },
  // Tenant portal pages.
  { label: "Statements", href: "/statements", icon: ScrollText, tone: "teal", roles: ["TENANT"] },
  { label: "Documents", href: "/documents", icon: FolderOpen, tone: "purple", roles: ["TENANT"] },
  { label: "Sign", href: "/sign", icon: PenLine, tone: "amber", roles: ["TENANT"] },
  { label: "Pay info", href: "/pay-info", icon: Landmark, tone: "green", roles: ["TENANT"] },
  {
    label: "Reports",
    href: "/reports",
    icon: BarChart3,
    tone: "blue",
    roles: [...ADMIN, "ACCOUNTANT"],
  },
  { label: "Notifications", href: "/notifications", icon: Bell, tone: "amber", roles: ALL },
  { label: "Profile", href: "/profile", icon: UserCircle, tone: "navy", roles: ["TENANT"] },
  {
    label: "Settings",
    icon: Settings,
    tone: "slate",
    roles: [...ADMIN, "ACCOUNTANT"],
    children: [
      {
        label: "Users and Roles",
        href: "/settings/users",
        icon: Users,
        tone: "purple",
        roles: ["SUPER_ADMIN"],
      },
      {
        label: "Rates and Rules",
        href: "/settings/rates",
        icon: BadgeDollarSign,
        tone: "amber",
        roles: [...ADMIN, "ACCOUNTANT"],
      },
      {
        label: "Property Profile",
        href: "/settings/property",
        icon: Building2,
        tone: "teal",
        roles: [...ADMIN, "ACCOUNTANT"],
      },
    ],
  },
];

/** Returns the menu a role is allowed to see, with empty groups removed. */
export function navForRole(role: Role, items: NavItem[] = NAV_ITEMS): NavItem[] {
  return items
    .filter((item) => item.roles.includes(role))
    .map((item) => (item.children ? { ...item, children: navForRole(role, item.children) } : item))
    .filter((item) => !item.children || item.children.length > 0);
}

function flatten(items: NavItem[]): NavItem[] {
  return items.flatMap((item) => [item, ...(item.children ? flatten(item.children) : [])]);
}

/** Finds the nav item (and its parent group) for a pathname, used by breadcrumbs. */
export function findNavTrail(pathname: string): NavItem[] {
  const trail: NavItem[] = [];
  const walk = (items: NavItem[], parents: NavItem[]): boolean => {
    for (const item of items) {
      if (item.href && (pathname === item.href || pathname.startsWith(`${item.href}/`))) {
        trail.push(...parents, item);
        return true;
      }
      if (item.children && walk(item.children, [...parents, item])) return true;
    }
    return false;
  };
  walk(NAV_ITEMS, []);
  return trail;
}

/** True when the role may open the page. Unknown paths are allowed (404 handles them). */
export function canAccessPath(role: Role, pathname: string): boolean {
  const match = flatten(NAV_ITEMS)
    .filter((item) => item.href && (pathname === item.href || pathname.startsWith(`${item.href}/`)))
    .sort((a, b) => (b.href?.length ?? 0) - (a.href?.length ?? 0))[0];
  return match ? match.roles.includes(role) : true;
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  MANAGER: "Manager",
  ACCOUNTANT: "Accountant",
  MAINTENANCE: "Maintenance",
  TENANT: "Tenant",
};

/** One slot in the mobile bottom tab bar. */
export interface MobileTab {
  label: string;
  href: string;
  icon: LucideIcon;
}

const HOME_TAB: MobileTab = { label: "Home", href: "/dashboard", icon: LayoutDashboard };

/**
 * The three role specific tabs that sit between Home and More on phones. Everything a role can
 * open that is not here is listed in the More sheet. Every href must be a page the role can access.
 */
export const MOBILE_TABS: Record<Role, readonly MobileTab[]> = {
  SUPER_ADMIN: [
    { label: "Units", href: "/units", icon: Building2 },
    { label: "Billing", href: "/billing/invoices", icon: Wallet },
    { label: "Jobs", href: "/maintenance", icon: Wrench },
  ],
  MANAGER: [
    { label: "Units", href: "/units", icon: Building2 },
    { label: "Billing", href: "/billing/invoices", icon: Wallet },
    { label: "Jobs", href: "/maintenance", icon: Wrench },
  ],
  ACCOUNTANT: [
    { label: "Invoices", href: "/billing/invoices", icon: FileText },
    { label: "Payments", href: "/billing/payments", icon: BadgeDollarSign },
    { label: "Expenses", href: "/expenses", icon: Receipt },
  ],
  MAINTENANCE: [
    { label: "Jobs", href: "/maintenance", icon: Wrench },
    { label: "Units", href: "/units", icon: Building2 },
    { label: "Inspect", href: "/inventory", icon: ClipboardCheck },
  ],
  TENANT: [
    { label: "Invoices", href: "/billing/invoices", icon: FileText },
    { label: "Requests", href: "/maintenance", icon: Wrench },
    { label: "Documents", href: "/documents", icon: FolderOpen },
  ],
};

/** Home plus the three role tabs. The More button is added by the tab bar itself. */
export function mobileTabsForRole(role: Role): MobileTab[] {
  return [HOME_TAB, ...MOBILE_TABS[role]];
}

/** Pages reachable from the More sheet: every page the role can open that has no tab. */
export function moreItemsForRole(role: Role): NavItem[] {
  const tabHrefs = new Set(mobileTabsForRole(role).map((t) => t.href));
  return flatten(navForRole(role)).filter((item) => item.href && !tabHrefs.has(item.href));
}
