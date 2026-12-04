"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { FormField } from "@/components/common/form-field";
import { InfoList } from "@/components/common/info-list";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { authApi, errorMessage, type NotificationPreferences } from "@/lib/api";
import { toast } from "@/lib/toast";
import {
  useMyPreferences,
  useMyTenant,
  useUpdateMyContact,
  useUpdateMyPreferences,
} from "../hooks/use-portal";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ContactCard() {
  const { data: tenant } = useMyTenant();
  const update = useUpdateMyContact();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!tenant) return;
    setPhone(tenant.phone);
    setEmail(tenant.email);
    setWhatsapp(tenant.whatsapp ?? "");
  }, [tenant]);

  if (!tenant) return <Skeleton className="h-72 rounded-2xl" />;
  const dirty =
    phone !== tenant.phone || email !== tenant.email || whatsapp !== (tenant.whatsapp ?? "");

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (phone.trim().length < 7) next.phone = "Enter a phone number";
    if (!EMAIL.test(email.trim())) next.email = "Enter a valid email address";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    try {
      await update.mutateAsync({
        phone: phone.trim(),
        email: email.trim(),
        whatsapp: whatsapp.trim() || null,
      });
      toast.success("Contact details saved", "The office will use these from now on.");
    } catch (error) {
      toast.error("Details not saved", errorMessage(error));
    }
  }

  return (
    <SectionCard title="Contact details">
      <InfoList
        className="mb-4 grid-cols-2 md:grid-cols-2"
        items={[
          { label: "Name", value: tenant.fullName },
          { label: "Unit", value: tenant.currentUnitNo },
        ]}
      />
      <form onSubmit={onSave} className="space-y-4" noValidate>
        <FormField label="Phone" htmlFor="me-phone" error={errors.phone} required>
          <Input
            id="me-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </FormField>
        <FormField label="Email" htmlFor="me-email" error={errors.email} required>
          <Input
            id="me-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </FormField>
        <FormField label="WhatsApp" htmlFor="me-whatsapp" hint="Leave empty to use your phone.">
          <Input
            id="me-whatsapp"
            type="tel"
            inputMode="tel"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
          />
        </FormField>
        <Button type="submit" className="w-full sm:w-auto" disabled={!dirty || update.isPending}>
          {update.isPending && <Loader2 className="animate-spin" />}
          Save details
        </Button>
      </form>
    </SectionCard>
  );
}

const CHANNELS: { key: keyof NotificationPreferences; label: string; hint: string }[] = [
  { key: "email", label: "Email", hint: "Invoices, receipts and notices." },
  { key: "sms", label: "SMS", hint: "Short reminders to your phone." },
  { key: "whatsapp", label: "WhatsApp", hint: "Reminders in WhatsApp." },
];

function PreferencesCard() {
  const { data } = useMyPreferences();
  const update = useUpdateMyPreferences();

  if (!data) return <Skeleton className="h-56 rounded-2xl" />;

  async function toggle(key: keyof NotificationPreferences, value: boolean) {
    if (!data) return;
    try {
      await update.mutateAsync({ ...data, [key]: value });
      toast.success(
        "Preference saved",
        `${key === "sms" ? "SMS" : key[0]?.toUpperCase() + key.slice(1)} is ${value ? "on" : "off"}.`,
      );
    } catch (error) {
      toast.error("Preference not saved", errorMessage(error));
    }
  }

  return (
    <SectionCard title="How we contact you">
      <div className="space-y-2">
        {CHANNELS.map((c) => (
          <label
            key={c.key}
            className="flex min-h-14 items-center justify-between gap-3 rounded-xl border px-4 py-2"
          >
            <span>
              <span className="block text-sm font-medium">{c.label}</span>
              <span className="block text-xs text-muted-foreground">{c.hint}</span>
            </span>
            <Switch
              checked={data[c.key]}
              disabled={update.isPending}
              onCheckedChange={(v) => void toggle(c.key, v)}
              aria-label={c.label}
            />
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Alerts in this app are always on, so you never miss something important.
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        Important notices about overdue rent, rent changes and your deposit are always sent by
        email.
      </p>
    </SectionCard>
  );
}

function PasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (current.length === 0) found.current = "Enter your current password";
    if (next.length < 8) found.next = "Use at least 8 characters";
    if (confirm !== next) found.confirm = "The passwords do not match";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await authApi.changePassword({ currentPassword: current, newPassword: next });
      toast.success("Password changed", "Use the new password next time you sign in.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (error) {
      toast.error("Password not changed", errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard title="Change password">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormField label="Current password" htmlFor="pw-current" error={errors.current}>
          <Input
            id="pw-current"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </FormField>
        <FormField label="New password" htmlFor="pw-new" error={errors.next}>
          <Input
            id="pw-new"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </FormField>
        <FormField label="Confirm new password" htmlFor="pw-confirm" error={errors.confirm}>
          <Input
            id="pw-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </FormField>
        <Button type="submit" className="w-full sm:w-auto" disabled={saving}>
          {saving && <Loader2 className="animate-spin" />}
          Change password
        </Button>
      </form>
    </SectionCard>
  );
}

/** The tenant's own details, how they are contacted, and their password. */
export function ProfileView() {
  return (
    <>
      <PageHeader title="Profile" description="Your contact details and settings." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ContactCard />
        <div className="space-y-4">
          <PreferencesCard />
          <PasswordCard />
        </div>
      </div>
    </>
  );
}
