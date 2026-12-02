import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function useTenants() {
  return useQuery({ queryKey: ["tenants"], queryFn: () => api.tenants.list({ pageSize: 500 }) });
}
