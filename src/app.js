const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const {
  config,
  isPhonePeConfigured,
  isWebhookAuthConfigured,
  isMainBackendConfigured,
} = require("./config/env");
const { getStats } = require("./store/paymentStore");
const webhookRoutes = require("./routes/webhook");
const paymentRoutes = require("./routes/payment");

const app = express();

app.set("trust proxy", 1);

app.use(helmet());

const corsOptions =
  config.corsOrigins === "*"
    ? { origin: true }
    : {
        origin: config.corsOrigins
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      };

app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// Minimal request logger
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms)`);
  });
  next();
});

// Root & health endpoints (Render health check uses /health)
app.get("/", (_req, res) => {
  res.status(200).json({
    service: "VibServer",
    status: "running",
    webhookEndpoint: "/webhook/phonepe",
    healthEndpoint: "/health",
  });
});

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    environment: config.nodeEnv,
    phonepeConfigured: isPhonePeConfigured(),
    webhookAuthConfigured: isWebhookAuthConfigured(),
    mainBackendConfigured: isMainBackendConfigured(),
    uptimeSeconds: Math.floor(process.uptime()),
    stats: getStats(),
    timestamp: new Date().toISOString(),
  });
});

// Routes
app.use("/webhook", webhookRoutes);
app.use("/api/payments", paymentRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler
app.use((err, _req, res, _next) => {
  const statusCode = err.statusCode || 500;
  console.error("[ERROR]", err.message, err.details || "");

  res.status(statusCode).json({
    success: false,
    message: err.message || "Internal server error",
    ...(config.nodeEnv !== "production" && err.details
      ? { details: err.details }
      : {}),
  });
});

module.exports = app;
