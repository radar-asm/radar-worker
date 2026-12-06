export const WEBHOOK_API: string =
  process.env.WEBHOOK_URL || "http://radar-api:8080/api/webhook";
export const RADAR_WEBHOOK_SECRET = process.env.RADAR_WEBHOOK_SECRET || "";
export const isDev: boolean = process.env.NODE_ENV === "dev";
export const isTest: boolean = process.env.NODE_ENV === "test";
export const isOsintMode = process.env.IS_OSINT === "true";
export const scanId = Number(process.env.SCAN_ID);

// Kept for compatibility with existing worker deployments; persistence is not used.
export const PATH: string = process.env.RADAR_DB_PATH || ":memory:";
