import { HttpRequest } from "@azure/functions";
import { expect, it } from "vitest";
import { handle, type Runtime } from "../../src/http/handler";

it("answers 504 when the time is over", async () => {
  const events: unknown[] = [];
  const runtime: Runtime = { telemetry: { write: (event) => events.push(event) }, clock: () => new Date("2026-12-25T10:00:00Z"), getServices: () => ({ ok: false, invalid: [] }) };
  const response = await handle(runtime, "ask", 20, () => new Promise(() => undefined))(new HttpRequest({ method: "POST", url: "https://b.example/api/ask" }));
  expect([response.status, JSON.parse(String(response.body)).code]).toEqual([504, "time_limit"]);
  expect(events).toMatchObject([{ operation: "ask", status: 504, code: "time_limit" }]);
});
