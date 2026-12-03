import { client } from "../client";
import type {
  CreatePropertyRequest,
  Id,
  ListQuery,
  Paginated,
  Property,
  UpdatePropertyRequest,
} from "../types";

export const propertiesApi = {
  list: (query?: ListQuery) => client.get<Paginated<Property>>("/properties", query),
  get: (id: Id) => client.get<Property>(`/properties/${id}`),
  create: (body: CreatePropertyRequest) => client.post<Property>("/properties", body),
  update: (id: Id, body: UpdatePropertyRequest) =>
    client.patch<Property>(`/properties/${id}`, body),
  uploadLogo: (id: Id, form: FormData) => client.upload<Property>(`/properties/${id}/logo`, form),
};
