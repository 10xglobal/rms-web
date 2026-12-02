import { addDays, addYears, format, isValid, parseISO } from "date-fns";
import { z } from "zod";
import { parseMoneyToCents } from "@/lib/utils/money";

const isoDateField = (label: string) =>
  z
    .string()
    .min(1, `Choose ${label}`)
    .refine(
      (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && isValid(parseISO(v)),
      `Choose a valid ${label}`,
    );

const amountField = (label: string, { allowZero }: { allowZero: boolean }) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${label}`)
    .refine(
      (v) => {
        const cents = parseMoneyToCents(v);
        return cents !== null && (allowZero ? cents >= 0 : cents > 0);
      },
      allowZero ? "Enter a valid amount" : "Enter an amount greater than zero",
    );

const dueDayField = z
  .string()
  .trim()
  .min(1, "Enter the due day")
  .regex(/^\d+$/, "Enter a whole number")
  .refine((v) => Number(v) >= 1 && Number(v) <= 28, "Choose a day from 1 to 28");

export const leaseTermsSchema = z
  .object({
    startDate: isoDateField("start date"),
    endDate: isoDateField("end date"),
    monthlyRent: amountField("the monthly rent", { allowZero: false }),
    deposit: amountField("the security deposit", { allowZero: true }),
    dueDay: dueDayField,
  })
  .superRefine((value, ctx) => {
    if (value.startDate && value.endDate && value.endDate <= value.startDate) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "The end date must be after the start date",
      });
    }
  });

export type LeaseTermsValues = z.infer<typeof leaseTermsSchema>;

/** One year after the start, ending the day before the anniversary. */
export function defaultEndDate(startDate: string): string {
  const start = parseISO(startDate);
  if (!isValid(start)) return "";
  return format(addDays(addYears(start, 1), -1), "yyyy-MM-dd");
}

export const renewLeaseSchema = (currentEndDate: string) =>
  z.object({
    endDate: isoDateField("new end date").refine(
      (v) => v > currentEndDate,
      "The new end date must be after the current end date",
    ),
    /** Empty keeps the current rent. */
    monthlyRent: z
      .string()
      .trim()
      .refine((v) => {
        if (v === "") return true;
        const cents = parseMoneyToCents(v);
        return cents !== null && cents > 0;
      }, "Enter an amount greater than zero"),
  });

export type RenewLeaseValues = z.infer<ReturnType<typeof renewLeaseSchema>>;

export const terminateLeaseSchema = z.object({
  moveOutDate: isoDateField("move out date"),
  reason: z.string().trim().min(2, "Give a short reason"),
});

export type TerminateLeaseValues = z.infer<typeof terminateLeaseSchema>;

export const agreementUploadSchema = z.object({
  notes: z.string().trim().max(300, "Keep the note under 300 characters"),
});
