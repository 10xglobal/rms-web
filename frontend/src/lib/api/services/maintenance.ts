import { client } from "../client";
import type {
  CostLine,
  CreateCostLineRequest,
  CreateMaintenanceJobRequest,
  Id,
  FileRef,
  Invoice,
  MaintenanceFilters,
  MaintenanceJob,
  MaintenanceJobDetail,
  MaintenanceStaff,
  Paginated,
  UpdateMaintenanceJobRequest,
} from "../types";

export const maintenanceApi = {
  list: (query?: MaintenanceFilters) =>
    client.get<Paginated<MaintenanceJob>>("/maintenance-jobs", query),
  get: (id: Id) => client.get<MaintenanceJobDetail>(`/maintenance-jobs/${id}`),
  create: (body: CreateMaintenanceJobRequest) =>
    client.post<MaintenanceJob>("/maintenance-jobs", body),
  update: (id: Id, body: UpdateMaintenanceJobRequest) =>
    client.patch<MaintenanceJob>(`/maintenance-jobs/${id}`, body),
  addCostLine: (id: Id, body: CreateCostLineRequest) =>
    client.post<CostLine>(`/maintenance-jobs/${id}/cost-lines`, body),
  removeCostLine: (id: Id, lineId: Id) =>
    client.delete(`/maintenance-jobs/${id}/cost-lines/${lineId}`),
  /** Form field: `file`. One photo per call. */
  addPhoto: (id: Id, form: FormData) =>
    client.upload<FileRef>(`/maintenance-jobs/${id}/photos`, form),
  complete: (id: Id) => client.post<MaintenanceJob>(`/maintenance-jobs/${id}/complete`),
  /** Creates the maintenance invoice for a completed, chargeable job. */
  generateInvoice: (id: Id) => client.post<Invoice>(`/maintenance-jobs/${id}/invoice`),
};

export const maintenanceStaffApi = {
  /** Active users with the MAINTENANCE role, for the assign picker. */
  list: () => client.get<MaintenanceStaff[]>("/maintenance-staff"),
};
