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

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
