const express = require("express");
const {
  createPhonePeOrder,
  checkPhonePeOrderStatus,
} = require("../utils/phonepe");
const { getOrder, upsertOrder } = require("../store/paymentStore");

const router = express.Router();

// POST /api/payments/create
// Creates a PhonePe Checkout v2 order from the server (keeps CLIENT_SECRET private).
router.post("/create", async (req, res, next) => {
  try {
    const { amount, merchantOrderId, phone, planName, redirectUrl } =
      req.body || {};

    const result = await createPhonePeOrder({
      amount,
      merchantOrderId,
      phone,
      planName,
      redirectUrl,
    });

    upsertOrder(result.merchantOrderId, {
      orderId: result.orderId,
      state: result.state,
      amount: result.amount,
      phone: String(phone || ""),
      planName: String(planName || ""),
      source: "api_create",
    });

    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
});

// GET /api/payments/status/:merchantOrderId
// Returns webhook-updated status immediately when terminal, or checks PhonePe live status.
router.get("/status/:merchantOrderId", async (req, res, next) => {
  try {
    const { merchantOrderId } = req.params;
    const forceLive = req.query.live === "true";

    const cached = getOrder(merchantOrderId);
    const isTerminal =
      cached &&
      (cached.state === "COMPLETED" ||
        cached.state === "FAILED" ||
        cached.state === "CANCELLED");

    if (cached && isTerminal && cached.webhookReceivedAt && !forceLive) {
      return res.status(200).json({
        success: true,
        source: "webhook",
        merchantOrderId: cached.merchantOrderId,
        orderId: cached.orderId || "",
        state: cached.state,
        amount: cached.amount || 0,
        transactionId: cached.transactionId || "",
        paymentMode: cached.paymentMode || "",
        lastEvent: cached.lastEvent || "",
        updatedAt: cached.updatedAt,
      });
    }

    const liveStatus = await checkPhonePeOrderStatus(merchantOrderId);

    upsertOrder(merchantOrderId, {
      orderId: liveStatus.orderId,
      state: liveStatus.state,
      amount: liveStatus.amount,
      transactionId: liveStatus.transactionId,
      paymentMode: liveStatus.paymentMode,
      lastCheckedAt: new Date().toISOString(),
    });

    return res.status(200).json({
      ...liveStatus,
      source: "phonepe_status_api",
    });
  } catch (error) {
    return next(error);
  }
});

// GET /api/payments/callback
// Simple landing page when PhonePe redirects back after checkout.
router.get("/callback", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Vibrantiq Payment</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      background: #f5f7fb;
      color: #1f2937;
    }
    .card {
      background: #ffffff;
      padding: 28px 32px;
      border-radius: 12px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.08);
      text-align: center;
      max-width: 380px;
    }
    h1 { font-size: 20px; margin: 0 0 10px; }
    p { font-size: 14px; color: #4b5563; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Payment Redirect Received</h1>
    <p>You can return to the Vibrantiq app while we confirm your payment status.</p>
  </div>
</body>
</html>`);
});

module.exports = router;
