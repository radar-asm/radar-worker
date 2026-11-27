/**
 * Indicates that an event could not be delivered to the Radar API after retries.
 * The orchestrator treats this as a fatal scan-level error so it never publishes
 * scan:finished after losing one or more host events.
 */
export class WebhookDeliveryError extends Error {
  constructor(
    public readonly eventName: string,
    message: string,
  ) {
    super(`Webhook delivery failed for ${eventName}: ${message}`);
    this.name = "WebhookDeliveryError";
  }
}
