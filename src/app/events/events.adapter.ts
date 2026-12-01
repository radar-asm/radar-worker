import { randomUUID } from "node:crypto";
import type { EventPublisher } from "../../core/entities/types";
import { WebhookDeliveryError } from "../../core/entities/eventDeliveryError";
import { RADAR_WEBHOOK_SECRET, WEBHOOK_API } from "../../infra/enviromentVariables";
import { createWebhookSignature } from "./webhookSignature";
import { logger } from "../../shared/systemLogger";
import { getErrorMessage } from "../../shared/utils/utils";

const MAX_ATTEMPTS = 4;
const REQUEST_TIMEOUT_MS = 15_000;
const RETRYABLE_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

export class BunEventPublisher implements EventPublisher {
  private webhook: string = WEBHOOK_API;
  private pendingRequests = new Set<Promise<void>>();

  constructor() {
    logger.info("EVENT", `Webhook configurado: ${this.webhook}`);
  }

  public async publish(event: string, status: string, payload: any): Promise<void> {
    const eventData = {
      timestamp: new Date().toISOString(),
      event,
      status,
      payload,
    };

    const eventId = randomUUID();
    const timestamp = String(Math.floor(Date.now() / 1000));
    const rawBody = JSON.stringify(eventData);
    const webhookUrl = new URL(this.webhook);
    const requestTarget = `${webhookUrl.pathname}${webhookUrl.search}`;
    const signature = createWebhookSignature(
      RADAR_WEBHOOK_SECRET,
      timestamp,
      eventId,
      requestTarget,
      rawBody,
    );

    let trackedRequest: Promise<void>;
    trackedRequest = this.sendWithRetry(eventData, {
      rawBody,
      timestamp,
      eventId,
      signature,
    })
      .catch((error: unknown) => {
        logger.error("EVENT", `No se pudo enviar ${event} a ${this.webhook}: ${getErrorMessage(error)}`);
        throw error;
      })
      .finally(() => {
        this.pendingRequests.delete(trackedRequest);
      });

    this.pendingRequests.add(trackedRequest);
    return trackedRequest;
  }

  private async sendWithRetry(
    eventData: {
      timestamp: string;
      event: string;
      status: string;
      payload: unknown;
    },
    authentication: {
      rawBody: string;
      timestamp: string;
      eventId: string;
      signature: string;
    },
  ): Promise<void> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        const response = await fetch(this.webhook, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Radar-Timestamp": authentication.timestamp,
            "X-Radar-Event-Id": authentication.eventId,
            "X-Radar-Signature": authentication.signature,
          },
          body: authentication.rawBody,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if (!response.ok) {
          const error = new Error(
            `Webhook respondió ${response.status} ${response.statusText}`,
          ) as Error & { statusCode?: number };
          error.statusCode = response.status;

          if (!RETRYABLE_HTTP_STATUSES.has(response.status)) {
            throw error;
          }
          throw error;
        }

        logger.info("EVENT", `Webhook aceptó ${eventData.event} (${response.status})`);
        return;
      } catch (error) {
        lastError = error;
        const statusCode =
          typeof error === "object" && error !== null && "statusCode" in error
            ? Number((error as { statusCode?: unknown }).statusCode)
            : null;
        const isNonRetryableHttpError =
          statusCode !== null &&
          Number.isFinite(statusCode) &&
          !RETRYABLE_HTTP_STATUSES.has(statusCode);

        if (isNonRetryableHttpError || attempt === MAX_ATTEMPTS) {
          break;
        }

        const delayMs = 500 * 2 ** (attempt - 1);
        logger.warn(
          "EVENT",
          `Fallo webhook ${eventData.event} (intento ${attempt}/${MAX_ATTEMPTS}): ${getErrorMessage(error)}. Reintentando en ${delayMs}ms.`,
        );
        await Bun.sleep(delayMs);
      }
    }

    throw new WebhookDeliveryError(
      eventData.event,
      lastError instanceof Error ? lastError.message : getErrorMessage(lastError),
    );
  }

  async flush(): Promise<void> {
    await Promise.allSettled(this.pendingRequests);
  }
}
