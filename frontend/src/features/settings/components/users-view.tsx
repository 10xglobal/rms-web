"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Loader2, UserPlus } from "lucide-react";
import { DataTable, type DataTableFilter } from "@/components/common/data-table";
import { DateText } from "@/components/common/date-text";
import { Fab } from "@/components/common/fab";
import { FormField } from "@/components/common/form-field";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ROLES, USE_MOCKS, errorMessage, type Role, type User } from "@/lib/api";
import { useAuth, ROLE_LABELS } from "@/lib/auth";
import { toast } from "@/lib/toast";
import { useTenants } from "@/features/tenants/hooks/use-tenants";
import { useCreateUser, useUpdateUser, useUsers } from "../hooks/use-settings";

const columns: ColumnDef<User, unknown>[] = [
  {
    accessorKey: "name",
    header: "Name",
    enableHiding: false,
    meta: { card: "title" },
    cell: ({ row }) => <span className="font-semibold">{row.original.name}</span>,
  },
  { accessorKey: "email", header: "Email", meta: { card: "subtitle" } },
  {
    accessorKey: "role",
    header: "Role",
    cell: ({ row }) => ROLE_LABELS[row.original.role],
  },
  {
    accessorKey: "lastLoginAt",
    header: "Last sign in",
    cell: ({ row }) =>
      row.original.lastLoginAt ? (
        <DateText value={row.original.lastLoginAt} withTime />
      ) : (
        <span className="text-muted-foreground">Never</span>
      ),
  },
  {
    accessorKey: "status",
    header: "Status",
    meta: { card: "trailing" },
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateUser();
  const tenants = useTenants();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("MANAGER");
  const [tenantId, setTenantId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function reset() {
    setName("");
    setEmail("");
    setPhone("");
    setRole("MANAGER");
    setTenantId("");
    setErrors({});
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Enter the full name";
    if (!EMAIL.test(email.trim())) next.email = "Enter a valid email address";
    if (role === "TENANT" && !tenantId) next.tenantId = "Choose the tenant this login belongs to";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    try {
      const user = await create.mutateAsync({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        role,
        tenantId: role === "TENANT" ? tenantId : null,
      });
      toast.success(
        "Invitation sent",
        `${user.name} will get an email to set a password and sign in as ${ROLE_LABELS[user.role]}.${USE_MOCKS ? " Demo invite link: /set-password?token=demo-invite" : ""}`,
      );
      reset();
      onClose();
    } catch (error) {
      toast.error("Could not invite user", errorMessage(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite a user</DialogTitle>
          <DialogDescription>
            They receive an email with a link to set a password.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormField label="Full name" htmlFor="inv-name" error={errors.name} required>
            <Input
              id="inv-name"
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </FormField>
          <FormField label="Email" htmlFor="inv-email" error={errors.email} required>
            <Input
              id="inv-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <FormField label="Phone" htmlFor="inv-phone">
            <Input
              id="inv-phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </FormField>
          <FormField label="Role" htmlFor="inv-role" required>
            <NativeSelect
              id="inv-role"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          {role === "TENANT" && (
            <FormField label="Tenant" htmlFor="inv-tenant" error={errors.tenantId} required>
              <NativeSelect
                id="inv-tenant"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
              >
                <option value="">Choose a tenant</option>
                {(tenants.data?.items ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <Loader2 className="animate-spin" />}
              Send invitation
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const { user: me } = useAuth();
  const update = useUpdateUser();
  const [role, setRole] = useState<Role | null>(null);
  const self = user !== null && user.id === me?.id;
  const current = role ?? user?.role ?? "MANAGER";

  async function save(body: { role?: Role; status?: User["status"] }, message: string) {
    if (!user) return;
    try {
      await update.mutateAsync({ id: user.id, body });
      toast.success(message, user.name);
      setRole(null);
      onClose();
    } catch (error) {
      toast.error("Could not update user", errorMessage(error));
    }
  }

  return (
    <Dialog
      open={user !== null}
      onOpenChange={(next) => {
        if (!next) {
          setRole(null);
          onClose();
        }
      }}
    >
      <DialogContent className="md:max-w-md">
        {user && (
          <>
            <DialogHeader>
              <DialogTitle>{user.name}</DialogTitle>
              <DialogDescription>{user.email}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <FormField
                label="Role"
                htmlFor="edit-role"
                hint={self ? "You cannot change your own role." : undefined}
              >
                <NativeSelect
                  id="edit-role"
                  value={current}
                  disabled={self}
                  onChange={(e) => setRole(e.target.value as Role)}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
                {user.status === "ACTIVE" ? (
                  <Button
                    variant="outline"
                    disabled={self || update.isPending}
                    onClick={() => save({ status: "DISABLED" }, "User deactivated")}
                  >
                    Deactivate
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    disabled={update.isPending}
                    onClick={() => save({ status: "ACTIVE" }, "User reactivated")}
                  >
                    Reactivate
                  </Button>
                )}
                <Button
                  disabled={self || role === null || role === user.role || update.isPending}
                  onClick={() => save({ role: current }, "Role updated")}
                >
                  {update.isPending && <Loader2 className="animate-spin" />}
                  Save role
                </Button>
              </div>
              {self && (
                <p className="text-xs text-muted-foreground">
                  You cannot deactivate your own account.
                </p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Users and their roles. Super admin only. Cards below md, a table from md. */
export function UsersView() {
  const { data, isLoading, isError, refetch } = useUsers();
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const filters = useMemo<DataTableFilter[]>(
    () => [
      {
        columnId: "role",
        label: "Role",
        options: ROLES.map((r) => ({ label: ROLE_LABELS[r], value: r })),
      },
      {
        columnId: "status",
        label: "Status",
        options: [
          { label: "Active", value: "ACTIVE" },
          { label: "Disabled", value: "DISABLED" },
        ],
      },
    ],
    [],
  );

  return (
    <>
      <PageHeader
        title="Users and Roles"
        description="Who can sign in and what they can do."
        actions={
          <Button className="hidden md:inline-flex" onClick={() => setInviting(true)}>
            <UserPlus /> Invite user
          </Button>
        }
      />
      <DataTable
        columns={columns}
        data={data?.items ?? []}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        searchPlaceholder="Search by name or email"
        filters={filters}
        onRowClick={setEditing}
        emptyTitle="No users yet"
        emptyDescription="Invite the first user to get started."
      />
      <div className="md:hidden">
        <Fab label="Invite user" icon={UserPlus} onClick={() => setInviting(true)} />
      </div>
      <InviteDialog open={inviting} onClose={() => setInviting(false)} />
      <EditDialog user={editing} onClose={() => setEditing(null)} />
    </>
  );
}
