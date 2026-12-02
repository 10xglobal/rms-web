import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function useInvoices() {
  return useQuery({ queryKey: ["invoices"], queryFn: () => api.invoices.list({ pageSize: 500 }) });
}
