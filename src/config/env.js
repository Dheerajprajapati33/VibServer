const dotenv = require("dotenv");

dotenv.config();

const stripTrailingSlash = (url = "") => String(url).replace(/\/+$/, "");

const baseUrl = stripTrailingSlash(
  process.env.PHONEPE_BASE_URL ||
    "https://api-preprod.phonepe.com/apis/pg-sandbox",
);

const defaultAuthUrl = baseUrl.includes("pg-sandbox")
  ? `${baseUrl}/v1/oauth/token`
  : "https://api.phonepe.com/apis/identity-manager/v1/oauth/token";

const config = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  corsOrigins: process.env.CORS_ORIGINS || "*",
  adminApiKey: process.env.ADMIN_API_KEY || "",
  phonepe: {
    clientId: process.env.PHONEPE_CLIENT_ID || "",
    clientVersion: String(process.env.PHONEPE_CLIENT_VERSION || "1"),
    clientSecret: process.env.PHONEPE_CLIENT_SECRET || "",
    baseUrl,
    authUrl: stripTrailingSlash(process.env.PHONEPE_AUTH_URL || defaultAuthUrl),
    redirectUrl: process.env.PHONEPE_REDIRECT_URL || "",
    webhookUsername: process.env.PHONEPE_WEBHOOK_USERNAME || "",
    webhookPassword: process.env.PHONEPE_WEBHOOK_PASSWORD || "",
  },
  mainBackend: {
    baseUrl: stripTrailingSlash(
      process.env.MAIN_BACKEND_BASE_URL ||
        "https://multimedia.anklegaming.biz/APIs/APIs.asmx",
    ),
    token: process.env.MAIN_BACKEND_TOKEN || "",
    autoActivate:
      String(process.env.MAIN_BACKEND_AUTO_ACTIVATE || "true").toLowerCase() !==
      "false",
  },
};

const isPhonePeConfigured = () =>
  Boolean(
    config.phonepe.clientId &&
      config.phonepe.clientSecret &&
      config.phonepe.clientVersion,
  );

const isWebhookAuthConfigured = () =>
  Boolean(config.phonepe.webhookUsername && config.phonepe.webhookPassword);

const isMainBackendConfigured = () =>
  Boolean(config.mainBackend.baseUrl && config.mainBackend.token);

module.exports = {
  config,
  isPhonePeConfigured,
  isWebhookAuthConfigured,
  isMainBackendConfigured,
};
