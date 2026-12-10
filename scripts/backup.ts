import { loadConfig } from "../apps/api/src/config.js";
import { openDatabase } from "../apps/api/src/db.js";
import { resolve } from "node:path";
const destination = process.argv[2];
if (!destination)
  throw Error("Usage: npm run backup -- /path/to/backup.sqlite");
const cfg = loadConfig();
if (resolve(destination) === resolve(cfg.DATABASE_PATH))
  throw Error("Choose a backup path different from the live database.");
const db = openDatabase(cfg.DATABASE_PATH);
try {
  await db.backup(destination);
  console.log(`Backup written to ${destination}`);
} finally {
  db.close();
}
