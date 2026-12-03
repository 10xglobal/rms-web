import { z } from "zod";
import { INSPECTION_TYPES, type CreateInspectionRequest } from "@/lib/api/types";

export const inspectionFormSchema = z.object({
  type: z.enum(INSPECTION_TYPES),
  leaseId: z.string().min(1, "Choose a lease"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the inspection date"),
  notes: z.string().trim().max(500, "Use 500 characters or fewer"),
});

export type InspectionFormValues = z.infer<typeof inspectionFormSchema>;

export function toInspectionRequest(values: InspectionFormValues): CreateInspectionRequest {
  return {
    leaseId: values.leaseId,
    type: values.type,
    date: values.date,
    notes: values.notes.trim() || null,
  };
}
