import { sqliteTable, text, integer, primaryKey } from "void/schema-d1";

export const drafts = sqliteTable("dev_drafts", {
  slug: text().primaryKey(),
  revision: text().notNull(),
  source: text().notNull(),
  updated: text().notNull(),
});
export const jobs = sqliteTable("jobs", {
  id: text().primaryKey(),
  slug: text().notNull(),
  due: integer().notNull(),
  targets: text().notNull(),
  revision: text(),
  snapshot: text(),
  state: text().notNull(),
  visibility: text().notNull(),
  fail: text(),
});
export const attempts = sqliteTable("attempts", {
  id: text().primaryKey(),
  job: text().notNull(),
  target: text().notNull(),
  status: text().notNull(),
  error: text(),
  artifact: text().notNull(),
});
export const publications = sqliteTable(
  "publications",
  {
    slug: text().notNull(),
    target: text().notNull(),
    revision: text().notNull(),
    external: text().notNull(),
    commit: text(),
    meta: text().notNull(),
    time: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.slug, t.target] })],
);
export const metrics = sqliteTable(
  "metrics",
  {
    slug: text().notNull(),
    target: text().notNull(),
    day: text().notNull(),
    views: integer(),
    cumulative: integer(),
  },
  (t) => [primaryKey({ columns: [t.slug, t.target, t.day] })],
);
export const imports = sqliteTable("imports", { slug: text().primaryKey() });

export * from "./legacy-auth-schema";
