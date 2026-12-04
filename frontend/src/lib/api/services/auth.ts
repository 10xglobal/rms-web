import { client } from "../client";
import type {
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  LoginResponse,
  ResetPasswordRequest,
  SetPasswordRequest,
  User,
} from "../types";

export const authApi = {
  login: (body: LoginRequest) =>
    client.post<LoginResponse>("/auth/login", body, { anonymous: true }),
  logout: () => client.post<void>("/auth/logout"),
  me: () => client.get<User>("/auth/me"),
  forgotPassword: (body: ForgotPasswordRequest) =>
    client.post<void>("/auth/forgot-password", body, { anonymous: true }),
  resetPassword: (body: ResetPasswordRequest) =>
    client.post<void>("/auth/reset-password", body, { anonymous: true }),
  /** First password for an invited user, using the token from the invite email. */
  setPassword: (body: SetPasswordRequest) =>
    client.post<void>("/auth/set-password", body, { anonymous: true }),
  changePassword: (body: ChangePasswordRequest) => client.post<void>("/auth/change-password", body),
};
