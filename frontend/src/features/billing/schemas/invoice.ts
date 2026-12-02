import { isValid, parseISO } from "date-fns";
import { z } from "zod";
import { INVOICE_TYPES } from "@/lib/api/types";
import { parseMoneyToCents } from "@/lib/utils/money";

const dateField = (label: string) =>
  z
    .string()
    .min(1, `Choose the ${label}`)
    .refine(
      (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && isValid(parseISO(v)),
      `Choose a valid ${label}`,
    );

/** Manual invoice form. Amount is text here and converted to cents on submit. */
export const createInvoiceSchema = z
  .object({
    leaseId: z.string().min(1, "Choose a lease"),
    type: z.enum(INVOICE_TYPES),
    description: z.string().trim().min(2, "Describe what the invoice is for"),
    amount: z
      .string()
      .trim()
      .min(1, "Enter the amount")
      .refine((v) => {
        const cents = parseMoneyToCents(v);
        return cents !== null && cents > 0;
      }, "Enter an amount greater than zero"),
    issueDate: dateField("issue date"),
    dueDate: dateField("due date"),
    /** "YYYY-MM", used for rent invoices. */
    period: z.string().regex(/^(\d{4}-\d{2})?$/, "Use a valid month"),
  })
  .superRefine((value, ctx) => {
    if (value.issueDate && value.dueDate && value.dueDate < value.issueDate) {
      ctx.addIssue({
        code: "custom",
        path: ["dueDate"],
        message: "The due date is before the issue date",
      });
    }
    if (value.type === "RENT" && !value.period) {
      ctx.addIssue({ code: "custom", path: ["period"], message: "Choose the billing month" });
    }
  });

export type CreateInvoiceValues = z.infer<typeof createInvoiceSchema>;
