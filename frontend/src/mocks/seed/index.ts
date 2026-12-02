import type { Db } from "../domain/db";
import { buildSeed } from "./build";

let db: Db | null = null;

/** The single in memory database. Built on first use, reset by reloading the page. */
export function getDb(): Db {
  db ??= buildSeed();
  return db;
}

/** Test and tooling hook: replace the database with a fresh seed. */
export function resetDb(): Db {
  db = buildSeed();
  return db;
}
