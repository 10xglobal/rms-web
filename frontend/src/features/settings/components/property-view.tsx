"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { StickyActionBar } from "@/components/common/fab";
import { FormField } from "@/components/common/form-field";
import { InfoList } from "@/components/common/info-list";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage, type Property } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "@/lib/toast";
import { useProperties, useUpdateProperty } from "@/features/units/hooks/use-units";
import { useUploadPropertyLogo } from "../hooks/use-settings";

type Draft = Pick<
  Property,
  "name" | "address" | "city" | "district" | "contactPhone" | "contactEmail"
> & { bankName: string; accountName: string; accountNumber: string; branch: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toDraft(p: Property): Draft {
  return {
    name: p.name,
    address: p.address,
    city: p.city,
    district: p.district,
    contactPhone: p.contactPhone,
    contactEmail: p.contactEmail,
    bankName: p.bank?.bankName ?? "",
    accountName: p.bank?.accountName ?? "",
    accountNumber: p.bank?.accountNumber ?? "",
    branch: p.bank?.branch ?? "",
  };
}

const BANK_FIELDS = ["bankName", "accountName", "accountNumber", "branch"] as const;

/** Name, address, contact details and the logo printed on PDFs. */
export function PropertyView() {
  const { user } = useAuth();
  // PATCH /properties and the logo upload are Super Admin and Manager only, others read.
  const canEdit = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";
  const { data, isLoading } = useProperties();
  const property = data?.items[0];
  const update = useUpdateProperty();
  const upload = useUploadPropertyLogo();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (property) setDraft(toDraft(property));
  }, [property]);

  if (isLoading || !property || !draft) return <Skeleton className="h-96 rounded-2xl" />;

  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(property));
  const set = (key: keyof Draft, v: string) => setDraft({ ...draft, [key]: v });

  async function onSave() {
    if (!property || !draft) return;
    const next: Record<string, string> = {};
    if (draft.name.trim() === "") next.name = "Enter the property name";
    if (draft.address.trim() === "") next.address = "Enter the address";
    if (!EMAIL.test(draft.contactEmail.trim())) next.contactEmail = "Enter a valid email address";
    const bankFilled = BANK_FIELDS.filter((k) => draft[k].trim() !== "").length;
    if (bankFilled > 0 && bankFilled < BANK_FIELDS.length)
      next.bank = "Fill in all four bank fields, or clear them all";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const { bankName, accountName, accountNumber, branch, ...details } = draft;
    try {
      await update.mutateAsync({
        id: property.id,
        body: {
          ...details,
          bank:
            bankFilled === 0
              ? null
              : {
                  bankName: bankName.trim(),
                  accountName: accountName.trim(),
                  accountNumber: accountNumber.trim(),
                  branch: branch.trim(),
                },
        },
      });
      toast.success("Property saved", "The new details appear on documents.");
    } catch (error) {
      toast.error("Property not saved", errorMessage(error));
    }
  }

  async function onLogo(file: File | undefined) {
    if (!file || !property) return;
    const form = new FormData();
    form.append("file", file);
    try {
      await upload.mutateAsync({ id: property.id, form });
      toast.success("Logo updated", "It is used in the header of PDFs.");
    } catch (error) {
      toast.error("Logo not updated", errorMessage(error));
    }
  }

  if (!canEdit) {
    return (
      <>
        <PageHeader
          title="Property Profile"
          description="Shown on invoices, receipts and reports. Only a manager can change it."
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Details">
            <InfoList
              className="md:grid-cols-2"
              items={[
                { label: "Property name", value: property.name },
                { label: "Address", value: property.address },
                { label: "City", value: property.city },
                { label: "District", value: property.district },
                { label: "Contact phone", value: property.contactPhone },
                { label: "Contact email", value: property.contactEmail },
              ]}
            />
          </SectionCard>
          <SectionCard title="Bank account for rent">
            <InfoList
              className="md:grid-cols-2"
              items={[
                { label: "Bank", value: property.bank?.bankName },
                { label: "Account name", value: property.bank?.accountName },
                { label: "Account number", value: property.bank?.accountNumber },
                { label: "Branch", value: property.bank?.branch },
              ]}
            />
          </SectionCard>
          <SectionCard title="Logo">
            {property.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed file URL, not optimisable
              <img
                src={property.logo.url}
                alt={`${property.name} logo`}
                className="max-h-28 max-w-full object-contain"
              />
            ) : (
              <p className="text-sm text-muted-foreground">No logo has been uploaded.</p>
            )}
          </SectionCard>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Property Profile" description="Shown on invoices, receipts and reports." />
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Details">
          <div className="space-y-4">
            <FormField label="Property name" htmlFor="prop-name" error={errors.name} required>
              <Input
                id="prop-name"
                value={draft.name}
                onChange={(e) => set("name", e.target.value)}
              />
            </FormField>
            <FormField label="Address" htmlFor="prop-address" error={errors.address} required>
              <Input
                id="prop-address"
                autoComplete="street-address"
                value={draft.address}
                onChange={(e) => set("address", e.target.value)}
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="City" htmlFor="prop-city">
                <Input
                  id="prop-city"
                  value={draft.city}
                  onChange={(e) => set("city", e.target.value)}
                />
              </FormField>
              <FormField label="District" htmlFor="prop-district">
                <Input
                  id="prop-district"
                  value={draft.district}
                  onChange={(e) => set("district", e.target.value)}
                />
              </FormField>
            </div>
            <FormField label="Contact phone" htmlFor="prop-phone">
              <Input
                id="prop-phone"
                type="tel"
                inputMode="tel"
                value={draft.contactPhone}
                onChange={(e) => set("contactPhone", e.target.value)}
              />
            </FormField>
            <FormField label="Contact email" htmlFor="prop-email" error={errors.contactEmail}>
              <Input
                id="prop-email"
                type="email"
                inputMode="email"
                value={draft.contactEmail}
                onChange={(e) => set("contactEmail", e.target.value)}
              />
            </FormField>
          </div>
        </SectionCard>
        <SectionCard title="Bank account for rent">
          <p className="mb-4 text-sm text-muted-foreground">
            Tenants see these details on their Pay info screen.
          </p>
          <div className="space-y-4">
            <FormField label="Bank" htmlFor="bank-name" error={errors.bank}>
              <Input
                id="bank-name"
                value={draft.bankName}
                onChange={(e) => set("bankName", e.target.value)}
              />
            </FormField>
            <FormField label="Account name" htmlFor="bank-account-name">
              <Input
                id="bank-account-name"
                value={draft.accountName}
                onChange={(e) => set("accountName", e.target.value)}
              />
            </FormField>
            <FormField label="Account number" htmlFor="bank-account-number">
              <Input
                id="bank-account-number"
                inputMode="numeric"
                value={draft.accountNumber}
                onChange={(e) => set("accountNumber", e.target.value)}
              />
            </FormField>
            <FormField label="Branch" htmlFor="bank-branch">
              <Input
                id="bank-branch"
                value={draft.branch}
                onChange={(e) => set("branch", e.target.value)}
              />
            </FormField>
          </div>
        </SectionCard>
        <SectionCard title="Logo">
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed p-6 text-center">
            {property.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- blob URL from the mock API, not optimisable
              <img
                src={property.logo.url}
                alt={`${property.name} logo`}
                className="max-h-28 max-w-full object-contain"
              />
            ) : (
              <p className="text-sm text-muted-foreground">No logo yet. PNG, JPG or SVG.</p>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label="Choose a logo"
              onChange={(e) => {
                void onLogo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button
              variant="outline"
              disabled={upload.isPending}
              onClick={() => fileRef.current?.click()}
            >
              {upload.isPending ? <Loader2 className="animate-spin" /> : <ImagePlus />}
              {property.logo ? "Replace logo" : "Upload logo"}
            </Button>
          </div>
        </SectionCard>
      </div>
      <StickyActionBar className="mt-4">
        <Button
          variant="outline"
          disabled={!dirty || update.isPending}
          onClick={() => {
            setDraft(toDraft(property));
            setErrors({});
          }}
        >
          Undo changes
        </Button>
        <Button disabled={!dirty || update.isPending} onClick={onSave}>
          {update.isPending && <Loader2 className="animate-spin" />}
          Save property
        </Button>
      </StickyActionBar>
    </>
  );
}
