import { expect, it } from "vitest";
import { processingGate } from "../apps/api/src/processing-gate.js";

it("rejects excess work immediately on the 1 GB profile and reuses released capacity", async () => {
  const gate = processingGate(1, 0);
  const release = await gate.acquire();
  await expect(gate.acquire()).rejects.toMatchObject({ statusCode: 503 });
  release();
  release();
  const second = await gate.acquire();
  await expect(gate.acquire()).rejects.toMatchObject({ statusCode: 503 });
  second();
});
it("hands a slot to the queued request without allowing a newer caller to steal it", async () => {
  const gate = processingGate(1, 1);
  const first = await gate.acquire();
  const waiting = gate.acquire();
  first();
  await expect(gate.acquire()).rejects.toMatchObject({ statusCode: 503 });
  const second = await waiting;
  second();
  (await gate.acquire())();
});
it("expires queued work and frees queue capacity", async () => {
  const gate = processingGate(1, 1, 10);
  const first = await gate.acquire();
  await expect(gate.acquire()).rejects.toMatchObject({ statusCode: 503 });
  const next = gate.acquire();
  first();
  (await next)();
});
