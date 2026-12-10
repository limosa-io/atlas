import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";
const db = openDatabase(loadConfig().DATABASE_PATH);
db.close();
console.log("Database migrations applied.");
