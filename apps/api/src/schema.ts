import {
  sqliteTable,
  text,
  integer,
  blob,
  primaryKey,
} from "drizzle-orm/sqlite-core";
export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
});
export const providers = sqliteTable(
  "providers",
  {
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.provider, t.subject] })],
);
export const sessions = sqliteTable("sessions", {
  hash: text("hash").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  csrf: text("csrf").notNull(),
  expires: integer("expires").notNull(),
});
export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  revision: integer("revision").notNull(),
  model: text("model").notNull(),
  updated: integer("updated").notNull(),
});
export const versions = sqliteTable(
  "versions",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    model: text("model").notNull(),
    created: integer("created").notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.revision] })],
);
export const assets = sqliteTable(
  "assets",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    content: blob("content", { mode: "buffer" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.name] })],
);
