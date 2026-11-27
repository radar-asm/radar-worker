import { scanId } from "../../infra/enviromentVariables";
import { logger } from "../../shared/systemLogger";
import { PHASES } from "../../shared/utils/const";
import { TARGET, getErrorMessage } from "../../shared/utils/utils";
import { BunEventPublisher } from "../events/events.adapter";
import { Orchestrator } from "../orchestrator/orchestrator";
import { normalizeScanTarget } from "../orchestrator/url.mapper";

const HEARTBEAT_INTERVAL_MS = 30_000;

async function main(target: string): Promise<void> {
  const publisher = new BunEventPublisher();
  const orchestrator = new Orchestrator(publisher);
  let heartbeatInFlight = false;

  const heartbeatTimer = setInterval((): void => {
    if (heartbeatInFlight) return;
    heartbeatInFlight = true;

    void publisher
      .publish("scan:heartbeat", "processing", {
        scanId,
        id: 0,
        status: "processing",
      })
      .catch((error: unknown): void => {
        logger.warn(PHASES.ORCHESTRATOR, `No se pudo enviar heartbeat: ${getErrorMessage(error)}`);
      })
      .finally((): void => {
        heartbeatInFlight = false;
      });
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();

  try {
    await orchestrator.start(target);
  } catch (error) {
    const reason = getErrorMessage(error);
    logger.error(
      PHASES.ORCHESTRATOR,
      `ERROR AL INTENTAR EJECUTAR EL ORQUESTADOR: ${reason}`,
    );

    try {
      await publisher.publish("scan:failed", "failed", {
        scanId,
        id: 0,
        status: "failed",
        reason,
      });
    } catch (publishError) {
      logger.error(
        PHASES.ORCHESTRATOR,
        `No se pudo reportar scan:failed a la API: ${getErrorMessage(publishError)}`,
      );
    }

    process.exitCode = 1;
  } finally {
    clearInterval(heartbeatTimer);
    await publisher.flush();
  }
}

if (TARGET) {
  void main(normalizeScanTarget(TARGET)).catch((error: unknown): void => {
    logger.error(PHASES.ORCHESTRATOR, `Error fatal fuera del orquestador: ${getErrorMessage(error)}`);
    process.exitCode = 1;
  });
}
