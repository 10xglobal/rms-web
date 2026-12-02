import { client } from "../client";
import type {
  AuditLog,
  AuditLogFilters,
  Paginated,
} from "../types";

export const auditLogsApi = {
  list: (query?: AuditLogFilters) => client.get<Paginated<AuditLog>>("/audit-logs", query),
};
