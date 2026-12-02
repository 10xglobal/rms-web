import { client } from "../client";
import type {
  Id,
  Paginated,
  Penalty,
  PenaltyFilters,
  WaivePenaltyRequest,
} from "../types";

export const penaltiesApi = {
  list: (query?: PenaltyFilters) => client.get<Paginated<Penalty>>("/penalties", query),
  get: (id: Id) => client.get<Penalty>(`/penalties/${id}`),
  waive: (id: Id, body: WaivePenaltyRequest) => client.post<Penalty>(`/penalties/${id}/waive`, body),
};
