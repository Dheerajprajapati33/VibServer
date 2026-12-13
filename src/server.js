const app = require("./app");
const { config } = require("./config/env");

const server = app.listen(config.port, "0.0.0.0", () => {
  console.log(`VibServer running on port ${config.port} (${config.nodeEnv})`);
  console.log(`Health check: http://localhost:${config.port}/health`);
  console.log(`Webhook URL:  http://localhost:${config.port}/webhook/phonepe`);
});

const shutdown = (signal) => {
  console.log(`${signal} received. Shutting down gracefully...`);
  server.close(() => {
    console.log("HTTP server closed.");
    process.exit(0);
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
