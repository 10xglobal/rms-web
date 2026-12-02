import { client } from "../client";
import type {
  CreateInventoryItemRequest,
  Id,
  InventoryFilters,
  InventoryItem,
  Paginated,
  UpdateInventoryItemRequest,
} from "../types";

export const inventoryApi = {
  list: (query?: InventoryFilters) =>
    client.get<Paginated<InventoryItem>>("/inventory-items", query),
  create: (body: CreateInventoryItemRequest) =>
    client.post<InventoryItem>("/inventory-items", body),
  update: (id: Id, body: UpdateInventoryItemRequest) =>
    client.patch<InventoryItem>(`/inventory-items/${id}`, body),
  remove: (id: Id) => client.delete(`/inventory-items/${id}`),
};
