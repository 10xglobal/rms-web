import { client } from "../client";
import type {
  CreateUnitRequest,
  Id,
  Paginated,
  Unit,
  UnitFilters,
  UpdateUnitRequest,
} from "../types";

export const unitsApi = {
  list: (query?: UnitFilters) => client.get<Paginated<Unit>>("/units", query),
  get: (id: Id) => client.get<Unit>(`/units/${id}`),
  create: (body: CreateUnitRequest) => client.post<Unit>("/units", body),
  update: (id: Id, body: UpdateUnitRequest) => client.patch<Unit>(`/units/${id}`, body),
};
