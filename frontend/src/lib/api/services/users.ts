import { client } from "../client";
import type {
  CreateUserRequest,
  Id,
  Paginated,
  RoleRecord,
  UpdateRolePermissionsRequest,
  UpdateUserRequest,
  User,
  UserFilters,
} from "../types";

export const usersApi = {
  list: (query?: UserFilters) => client.get<Paginated<User>>("/users", query),
  get: (id: Id) => client.get<User>(`/users/${id}`),
  create: (body: CreateUserRequest) => client.post<User>("/users", body),
  update: (id: Id, body: UpdateUserRequest) => client.patch<User>(`/users/${id}`, body),
};

export const rolesApi = {
  list: () => client.get<RoleRecord[]>("/roles"),
  updatePermissions: (id: Id, body: UpdateRolePermissionsRequest) =>
    client.put<RoleRecord>(`/roles/${id}/permissions`, body),
};
