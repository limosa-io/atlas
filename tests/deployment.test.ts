import { expect, it } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import { configSchema } from "../apps/api/src/config.js";

it("trusts forwarded client IPs only when explicitly behind one proxy", async () => {
  for (const hops of [0, 1]) {
    const { app } = await buildApp(configSchema.parse({
      NODE_ENV: "test", DATABASE_PATH: ":memory:", TRUST_PROXY_HOPS: hops,
    }));
    app.get("/proxy-test", async (req) => ({ ip: req.ip }));
    try {
      const response = await app.inject({
        url: "/proxy-test", remoteAddress: "127.0.0.1",
        headers: { "x-forwarded-for": "198.51.100.7" },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().ip).toBe(hops ? "198.51.100.7" : "127.0.0.1");
    } finally { await app.close(); }
  }
  expect(configSchema.safeParse({ TRUST_PROXY_HOPS: 2 }).success).toBe(false);
});
