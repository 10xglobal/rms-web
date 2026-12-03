"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { StickyActionBar } from "@/components/common/fab";
import { FormField } from "@/components/common/form-field";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage, ID_TYPES, type Tenant } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { useCreateTenant, useUpdateTenant } from "../hooks/use-tenants";
import {
  ID_TYPE_LABELS,
  tenantFormDefaults,
  tenantFormSchema,
  toCreateTenantRequest,
  type TenantFormValues,
} from "../schemas/tenant";

export interface TenantFormProps {
  /** Pass a tenant to edit it, leave empty to create one. */
  tenant?: Tenant;
  onSaved: (tenant: Tenant) => void;
  onCancel: () => void;
  /**
   * `sticky` pins the buttons above the tab bar (full pages). `inline` puts them at the end of
   * the form, for use inside the lease wizard.
   */
  actions?: "sticky" | "inline";
}

const FIELD_MAP: Record<string, string> = {
  "emergencyContact.name": "emergencyName",
  "emergencyContact.phone": "emergencyPhone",
  "emergencyContact.relationship": "emergencyRelationship",
};

/** Create and edit form for a tenant. Single column on phones, two columns from md. */
export function TenantForm({ tenant, onSaved, onCancel, actions = "sticky" }: TenantFormProps) {
  const createTenant = useCreateTenant();
  const updateTenant = useUpdateTenant();
  const [sameWhatsapp, setSameWhatsapp] = useState(
    !!tenant && !!tenant.whatsapp && tenant.whatsapp === tenant.phone,
  );

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<TenantFormValues>({
    resolver: zodResolver(tenantFormSchema),
    defaultValues: tenantFormDefaults(tenant),
  });

  const idType = watch("idType");
  const phone = watch("phone");

  useEffect(() => {
    if (sameWhatsapp) setValue("whatsapp", phone, { shouldValidate: false });
  }, [sameWhatsapp, phone, setValue]);

  async function onSubmit(values: TenantFormValues) {
    const body = toCreateTenantRequest(values);
    try {
      const saved = tenant
        ? await updateTenant.mutateAsync({ id: tenant.id, body })
        : await createTenant.mutateAsync(body);
      toast.success(
        tenant ? "Tenant updated" : "Tenant added",
        tenant ? "The tenant details are saved." : `${saved.fullName} was added as a tenant.`,
      );
      onSaved(saved);
    } catch (error) {
      if (!applyFieldErrors(error, setError, FIELD_MAP))
        toast.error("Tenant not saved", errorMessage(error));
    }
  }

  const buttons = (
    <>
      <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
        Cancel
      </Button>
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" />}
        {tenant ? "Save changes" : "Save tenant"}
      </Button>
    </>
  );

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <SectionCard title="Personal details">
        <div className="grid gap-4 md:grid-cols-2">
          <FormField
            label="Full name"
            htmlFor="tenant-name"
            error={errors.fullName?.message}
            required
            className="md:col-span-2"
          >
            <Input
              id="tenant-name"
              autoComplete="name"
              aria-invalid={!!errors.fullName}
              {...register("fullName")}
            />
          </FormField>
          <FormField label="ID type" htmlFor="tenant-id-type" required>
            <NativeSelect id="tenant-id-type" {...register("idType")}>
              {ID_TYPES.map((type) => (
                <option key={type} value={type}>
                  {ID_TYPE_LABELS[type]}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField
            label={idType === "NIC" ? "NIC number" : "Passport number"}
            htmlFor="tenant-id-number"
            error={errors.idNumber?.message}
            required
          >
            <Input
              id="tenant-id-number"
              autoCapitalize="characters"
              autoComplete="off"
              placeholder={idType === "NIC" ? "901234567V or 199012345678" : "N1234567"}
              aria-invalid={!!errors.idNumber}
              {...register("idNumber")}
            />
          </FormField>
          <FormField
            label="Address"
            htmlFor="tenant-address"
            error={errors.address?.message}
            className="md:col-span-2"
          >
            <Textarea
              id="tenant-address"
              rows={2}
              autoComplete="street-address"
              {...register("address")}
            />
          </FormField>
        </div>
      </SectionCard>

      <SectionCard title="Contact">
        <div className="grid gap-4 md:grid-cols-2">
          <FormField label="Phone" htmlFor="tenant-phone" error={errors.phone?.message} required>
            <Input
              id="tenant-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+94 77 123 4567"
              aria-invalid={!!errors.phone}
              {...register("phone")}
            />
          </FormField>
          <FormField label="Email" htmlFor="tenant-email" error={errors.email?.message} required>
            <Input
              id="tenant-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!!errors.email}
              {...register("email")}
            />
          </FormField>
          <FormField
            label="WhatsApp number"
            htmlFor="tenant-whatsapp"
            error={errors.whatsapp?.message}
            hint="Used for rent reminders and receipts. Leave empty if the tenant has none."
            className="md:col-span-2"
          >
            <Input
              id="tenant-whatsapp"
              type="tel"
              inputMode="tel"
              placeholder="+94 77 123 4567"
              disabled={sameWhatsapp}
              aria-invalid={!!errors.whatsapp}
              {...register("whatsapp")}
            />
            <label className="mt-1 flex min-h-11 items-center gap-3 text-sm">
              <Checkbox
                checked={sameWhatsapp}
                onCheckedChange={(checked) => {
                  const same = checked === true;
                  setSameWhatsapp(same);
                  if (!same) setValue("whatsapp", "");
                }}
              />
              Same as the phone number
            </label>
          </FormField>
        </div>
      </SectionCard>

      <SectionCard title="Emergency contact">
        <div className="grid gap-4 md:grid-cols-2">
          <FormField
            label="Contact name"
            htmlFor="tenant-emergency-name"
            error={errors.emergencyName?.message}
            required
          >
            <Input
              id="tenant-emergency-name"
              aria-invalid={!!errors.emergencyName}
              {...register("emergencyName")}
            />
          </FormField>
          <FormField
            label="Relationship"
            htmlFor="tenant-emergency-relationship"
            error={errors.emergencyRelationship?.message}
            required
          >
            <Input
              id="tenant-emergency-relationship"
              placeholder="Spouse, parent, friend"
              aria-invalid={!!errors.emergencyRelationship}
              {...register("emergencyRelationship")}
            />
          </FormField>
          <FormField
            label="Contact phone"
            htmlFor="tenant-emergency-phone"
            error={errors.emergencyPhone?.message}
            required
          >
            <Input
              id="tenant-emergency-phone"
              type="tel"
              inputMode="tel"
              placeholder="+94 71 123 4567"
              aria-invalid={!!errors.emergencyPhone}
              {...register("emergencyPhone")}
            />
          </FormField>
        </div>
      </SectionCard>

      {actions === "sticky" ? (
        <StickyActionBar>{buttons}</StickyActionBar>
      ) : (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{buttons}</div>
      )}
    </form>
  );
}
