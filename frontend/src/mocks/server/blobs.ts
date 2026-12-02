import type { FileRef, Id } from "@/lib/api/types";
import type { Db } from "../domain/db";
import { registerFile } from "../domain/engine";

/** Bytes of files uploaded through the mock API, keyed by file id. Lost on reload like the rest of the mock data. */
const blobs = new Map<Id, Blob>();

export function getBlob(id: Id): Blob | undefined {
  return blobs.get(id);
}

/** Stores an uploaded file and registers it so GET /files/{id} can serve it. */
export function storeUpload(db: Db, file: File): FileRef {
  const ref = registerFile(db, {
    name: file.name,
    contentType: file.type || "application/octet-stream",
    sizeBytes: file.size,
  });
  blobs.set(ref.id, file);
  return ref;
}

export function readFormFile(form: FormData, field = "file"): File | null {
  const value = form.get(field);
  return value instanceof File ? value : null;
}
