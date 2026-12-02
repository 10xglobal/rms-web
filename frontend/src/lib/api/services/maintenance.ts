import { client } from "../client";
import type {
  CostLine,
  CreateCostLineRequest,
  CreateMaintenanceJobRequest,
  Id,
  Invoice,
  MaintenanceFilters,
  MaintenanceJob,
  MaintenanceJobDetail,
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
  complete: (id: Id) => client.post<MaintenanceJob>(`/maintenance-jobs/${id}/complete`),
  /** Creates the maintenance invoice for a completed, chargeable job. */
  generateInvoice: (id: Id) => client.post<Invoice>(`/maintenance-jobs/${id}/invoice`),
};
