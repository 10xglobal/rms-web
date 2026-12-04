import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().min(1, "Enter your email").pipe(z.email("Enter a valid email address")),
  password: z.string().min(1, "Enter your password"),
  rememberMe: z.boolean(),
});

export type LoginValues = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().min(1, "Enter your email").pipe(z.email("Enter a valid email address")),
});

export const setPasswordSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters"),
    confirm: z.string().min(1, "Repeat the password"),
  })
  .refine((v) => v.password === v.confirm, {
    path: ["confirm"],
    message: "The passwords do not match",
  });

export type SetPasswordValues = z.infer<typeof setPasswordSchema>;

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
