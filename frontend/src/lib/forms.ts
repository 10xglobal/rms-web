import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiError } from "@/lib/api";

/**
 * Copies the field level messages of an API validation error onto a React Hook Form.
 * `fieldMap` renames API fields that the form calls something else (for example
 * `baseRentCents` to `baseRent`). Returns true when at least one field message was shown.
 */
export function applyFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fieldMap: Record<string, string> = {},
): boolean {
  if (!(error instanceof ApiError)) return false;
  let applied = false;
  for (const [field, messages] of Object.entries(error.fieldErrors)) {
    const message = messages[0];
    if (!message) continue;
    setError((fieldMap[field] ?? field) as Path<T>, { type: "server", message });
    applied = true;
  }
  return applied;
}
