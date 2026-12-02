import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** The grid filters and paginates client side, so fetch one large page. */
export function useUnits() {
  return useQuery({ queryKey: ["units"], queryFn: () => api.units.list({ pageSize: 500 }) });
}
