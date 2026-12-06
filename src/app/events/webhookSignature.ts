import { createHmac } from "node:crypto";

export function createWebhookSignature(
  secret: string,
  timestamp: string,
  eventId: string,
  requestTarget: string,
  rawBody: string,
): string {
  if (secret.length < 32) {
    throw new Error("RADAR_WEBHOOK_SECRET must contain at least 32 characters");
  }

  return createHmac("sha256", secret)
    .update(`${timestamp}.${eventId}.${requestTarget}.${rawBody}`)
    .digest("hex");
}
