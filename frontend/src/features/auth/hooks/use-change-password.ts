import { useMutation } from "@tanstack/react-query";
import { authApi, type ChangePasswordRequest } from "@/lib/api";

export function useChangePassword() {
  return useMutation({ mutationFn: (body: ChangePasswordRequest) => authApi.changePassword(body) });
}
