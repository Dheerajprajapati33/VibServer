const express = require("express");
const { config } = require("../config/env");
const { verifyWebhookAuthorization } = require("../utils/phonepe");
const { activateSubscriptionInMainBackend } = require("../utils/mainBackend");
const {
  getOrder,
  upsertOrder,
  recordWebhookEvent,
  getRecentWebhookEvents,
} = require("../store/paymentStore");

const router = express.Router();

// POST /webhook/phonepe
// Configure this exact public HTTPS URL in PhonePe Business Dashboard -> Webhooks
router.post("/phonepe", async (req, res) => {
  try {
    const authHeader = req.get("Authorization") || "";
    const authCheck = verifyWebhookAuthorization(authHeader);

    if (!authCheck.valid) {
      console.warn(
        `[WEBHOOK] Rejected unauthorized PhonePe webhook: ${authCheck.reason}`,
      );
      return res.status(401).json({
        success: false,
        message: "Unauthorized webhook request",
      });
    }

    const body = req.body || {};
    const event = body.event || "UNKNOWN_EVENT";
    const payload = body.payload || body;

    const merchantOrderId = payload?.merchantOrderId || "";
    const orderId = payload?.orderId || "";
    const state = payload?.state || "";
    const amountPaise = Number(payload?.amount);
    const amount = Number.isFinite(amountPaise) ? amountPaise / 100 : null;
    const firstPaymentDetail = Array.isArray(payload?.paymentDetails)
      ? payload.paymentDetails[0]
      : null;

    const transactionId = firstPaymentDetail?.transactionId || "";
    const utr = firstPaymentDetail?.rail?.utr || "";
    const paymentMode = firstPaymentDetail?.paymentMode || "";
    const metaInfo = payload?.metaInfo || {};
    const phone = String(metaInfo.udf1 || "").trim();
    const planName = String(metaInfo.udf2 || "").trim();

    let activation = { attempted: false, activated: false, reason: "not_completed" };

    // Auto-activate subscription in main backend when payment completes (with idempotency).
    if (event === "checkout.order.completed" || state === "COMPLETED") {
      const existingOrder = merchantOrderId ? getOrder(merchantOrderId) : null;

      if (existingOrder?.subscriptionActivated) {
        activation = {
          attempted: false,
          activated: true,
          reason: "already_activated",
        };
      } else {
        try {
          activation = await activateSubscriptionInMainBackend({
            phone,
            subscriptionName: planName,
            utrNumber: utr || transactionId || merchantOrderId,
          });
        } catch (err) {
          activation = {
            attempted: true,
            activated: false,
            reason: err.message || "main_backend_request_failed",
          };
        }
      }
    }

    recordWebhookEvent({
      event,
      merchantOrderId,
      orderId,
      state,
      amount,
      transactionId,
      utr,
      paymentMode,
      phone,
      planName,
      authVerified: !authCheck.skipped,
      activation,
      payload,
    });

    if (merchantOrderId) {
      upsertOrder(merchantOrderId, {
        orderId,
        state: state || "UNKNOWN",
        lastEvent: event,
        amount,
        transactionId,
        utr,
        paymentMode,
        phone,
        planName,
        subscriptionActivated: Boolean(activation.activated),
        activationResult: activation,
        webhookReceivedAt: new Date().toISOString(),
        rawWebhookPayload: payload,
      });
    }

    console.log(
      `[WEBHOOK] event=${event} merchantOrderId=${merchantOrderId || "N/A"} state=${state || "N/A"} authVerified=${!authCheck.skipped} activated=${Boolean(activation.activated)}`,
    );

    return res.status(200).json({
      success: true,
      received: true,
      event,
      merchantOrderId,
      activation,
    });
  } catch (error) {
    console.error("[WEBHOOK] Error processing PhonePe webhook:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to process webhook",
    });
  }
});

// GET /webhook/phonepe/events
// Optional debug endpoint to verify incoming webhooks after deploying on Render.
// If ADMIN_API_KEY is set, pass header: x-admin-key: <ADMIN_API_KEY>
router.get("/phonepe/events", (req, res) => {
  if (config.adminApiKey) {
    const providedKey = req.get("x-admin-key") || req.query.key || "";
    if (providedKey !== config.adminApiKey) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized. Provide a valid x-admin-key header.",
      });
    }
  }

  const limit = Number(req.query.limit) || 25;
  const events = getRecentWebhookEvents(limit);

  return res.status(200).json({
    success: true,
    count: events.length,
    events,
  });
});

module.exports = router;
