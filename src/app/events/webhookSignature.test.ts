import { createHmac, randomUUID } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { createWebhookSignature } from "./webhookSignature";

describe("worker webhook signature", () => {
  test("signs the same canonical payload used by the API", () => {
    const secret = "test-secret-that-is-at-least-32-characters-long";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const eventId = randomUUID();
    const target = "/api/webhook?tenant_id=1&org_id=2";
    const body = JSON.stringify({ event: "scan:heartbeat", payload: { scanId: 1 } });
    const expected = createHmac("sha256", secret)
      .update(`${timestamp}.${eventId}.${target}.${body}`)
      .digest("hex");

    expect(createWebhookSignature(secret, timestamp, eventId, target, body)).toBe(expected);
  });

  test("rejects weak shared secrets", () => {
    expect(() => createWebhookSignature("short", "1", randomUUID(), "/", "{}")).toThrow();
  });
});
