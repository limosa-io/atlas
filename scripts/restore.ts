import Database from "better-sqlite3";
import { existsSync, copyFileSync, constants } from "node:fs";
const [source, destination] = process.argv.slice(2);
if (!source || !destination)
  throw Error("Usage: npm run restore -- backup.sqlite new-database.sqlite");
if (existsSync(destination))
  throw Error(
    "Restore requires a new destination. Stop the server and choose a new path.",
  );
const backup = new Database(source, { readonly: true, fileMustExist: true });
try {
  if (backup.pragma("integrity_check", { simple: true }) !== "ok")
    throw Error("Backup integrity check failed.");
  if ((backup.pragma("foreign_key_check") as unknown[]).length)
    throw Error("Backup foreign keys are invalid.");
} finally {
  backup.close();
}
copyFileSync(source, destination, constants.COPYFILE_EXCL);
console.log(
  `Restored to ${destination}. Point DATABASE_PATH to this file before starting the server.`,
);
