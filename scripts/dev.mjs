import { createHash } from "node:crypto";
import { unlink } from "node:fs/promises";
import { connect, createServer } from "node:net";
import concurrently from "concurrently";

// Coordinate terminal, VS Code and agent launches within this checkout only.
// The previous launcher closes the connection after both watchers have exited.
const endpoint =
  process.platform === "win32"
    ? `\\\\.\\pipe\\atlas-${createHash("sha256").update(process.cwd()).digest("hex")}`
    : "node_modules/.atlas-dev.sock";

await new Promise((resolve, reject) => {
  const client = connect(endpoint, () => {
    console.log("Restarting the Atlas web and API servers…");
    client.write("restart");
  });
  client.on("end", resolve);
  client.on("error", (error) => {
    if (error.code === "ENOENT") resolve();
    else if (error.code === "ECONNREFUSED" && process.platform !== "win32")
      unlink(endpoint).then(resolve, reject);
    else reject(error);
  });
});

let restarting = false;
const control = createServer((client) => {
  client.on("error", () => client.destroy());
  client.once("data", async (message) => {
    if (message.toString() !== "restart" || restarting) return client.destroy();
    restarting = true;
    for (const command of commands) command.kill("SIGTERM");
    await finished;
    client.end();
  });
});
await new Promise((resolve, reject) => {
  control.once("error", reject);
  control.listen(endpoint, resolve);
});

const { commands, result } = concurrently(["npm:dev:api", "npm:dev:web"], {
  killOthersOn: ["success", "failure"],
});
const finished = result
  .catch(() => {
    if (!restarting) process.exitCode = 1;
  })
  .finally(() => control.close());
await finished;
