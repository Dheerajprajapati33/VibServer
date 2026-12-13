const crypto = require("crypto");
const {
  config,
  isPhonePeConfigured,
  isWebhookAuthConfigured,
} = require("../config/env");

let cachedToken = null;
let cachedTokenExpiresAt = 0;

const generateMerchantOrderId = (prefix = "VIB") => {
  const randomPart = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}_${Date.now()}_${randomPart}`;
};

const assertPhonePeConfigured = () => {
  if (!isPhonePeConfigured()) {
    const err = new Error(
      "PhonePe credentials are missing. Set PHONEPE_CLIENT_ID, PHONEPE_CLIENT_VERSION, and PHONEPE_CLIENT_SECRET.",
    );
    err.statusCode = 500;
    throw err;
  }
};

const getPhonePeAuthToken = async () => {
  assertPhonePeConfigured();

  const now = Date.now();
  if (cachedToken && now < cachedTokenExpiresAt - 30 * 1000) {
    return cachedToken;
  }

  const body = new URLSearchParams({
    client_id: config.phonepe.clientId,
    client_version: config.phonepe.clientVersion,
    client_secret: config.phonepe.clientSecret,
    grant_type: "client_credentials",
  }).toString();

  const response = await fetch(config.phonepe.authUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok || !data?.access_token) {
    const err = new Error(
      data?.message ||
        data?.error_description ||
        `PhonePe auth failed (HTTP ${response.status})`,
    );
    err.statusCode = 502;
    err.details = data;
    throw err;
  }

  cachedToken = data.access_token;
  // PhonePe typically returns expires_at (epoch seconds) or expires_in (seconds)
  if (data.expires_at) {
    const expiresAtMs = Number(data.expires_at) * 1000;
    cachedTokenExpiresAt = Number.isFinite(expiresAtMs)
      ? expiresAtMs
      : now + 5 * 60 * 1000;
  } else if (data.expires_in) {
    cachedTokenExpiresAt = now + Number(data.expires_in) * 1000;
  } else {
    cachedTokenExpiresAt = now + 5 * 60 * 1000;
  }

  return cachedToken;
};

const createPhonePeOrder = async ({
  amount,
  merchantOrderId,
  phone = "",
  planName = "",
  redirectUrl = "",
}) => {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    const err = new Error("Invalid payment amount. Must be a positive number.");
    err.statusCode = 400;
    throw err;
  }

  const orderId = merchantOrderId || generateMerchantOrderId();
  const finalRedirectUrl = redirectUrl || config.phonepe.redirectUrl;

  if (!finalRedirectUrl) {
    const err = new Error(
      "redirectUrl is required. Pass redirectUrl in request body or set PHONEPE_REDIRECT_URL.",
    );
    err.statusCode = 400;
    throw err;
  }

  const accessToken = await getPhonePeAuthToken();

  const payload = {
    merchantOrderId: orderId,
    amount: Math.round(numericAmount * 100), // rupees -> paise
    expireAfter: 1200,
    metaInfo: {
      udf1: String(phone || ""),
      udf2: String(planName || ""),
    },
    paymentFlow: {
      type: "PG_CHECKOUT",
      message: planName ? `Vibrantiq - ${planName}` : "Vibrantiq Subscription",
      merchantUrls: {
        redirectUrl: finalRedirectUrl,
      },
    },
  };

  const response = await fetch(`${config.phonepe.baseUrl}/checkout/v2/pay`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `O-Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok || !data?.redirectUrl) {
    const err = new Error(
      data?.message ||
        data?.code ||
        `Failed to create PhonePe order (HTTP ${response.status})`,
    );
    err.statusCode = 502;
    err.details = data;
    throw err;
  }

  return {
    success: true,
    merchantOrderId: orderId,
    orderId: data.orderId || "",
    state: data.state || "PENDING",
    amount: numericAmount,
    redirectUrl: data.redirectUrl,
    data,
  };
};

const checkPhonePeOrderStatus = async (merchantOrderId) => {
  if (!merchantOrderId) {
    const err = new Error("merchantOrderId is required.");
    err.statusCode = 400;
    throw err;
  }

  const accessToken = await getPhonePeAuthToken();

  const response = await fetch(
    `${config.phonepe.baseUrl}/checkout/v2/order/${encodeURIComponent(merchantOrderId)}/status?details=false`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `O-Bearer ${accessToken}`,
      },
    },
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const err = new Error(
      data?.message ||
        data?.code ||
        `Failed to check PhonePe order status (HTTP ${response.status})`,
    );
    err.statusCode = response.status === 404 ? 404 : 502;
    err.details = data;
    throw err;
  }

  const firstPaymentDetail = Array.isArray(data?.paymentDetails)
    ? data.paymentDetails[0]
    : null;

  return {
    success: true,
    merchantOrderId,
    orderId: data?.orderId || "",
    state: data?.state || "PENDING",
    amount: data?.amount ? Number(data.amount) / 100 : 0,
    transactionId: firstPaymentDetail?.transactionId || "",
    paymentMode: firstPaymentDetail?.paymentMode || "",
    data,
  };
};

// PhonePe Checkout v2 Webhook Auth Verification:
// Authorization header contains SHA256(username:password) hex digest.
const verifyWebhookAuthorization = (authHeader = "") => {
  if (!isWebhookAuthConfigured()) {
    return { valid: true, skipped: true };
  }

  if (!authHeader || typeof authHeader !== "string") {
    return { valid: false, skipped: false, reason: "Missing Authorization header" };
  }

  const provided = authHeader.trim().replace(/^SHA256\s+/i, "").toLowerCase();
  const expected = crypto
    .createHash("sha256")
    .update(
      `${config.phonepe.webhookUsername}:${config.phonepe.webhookPassword}`,
      "utf8",
    )
    .digest("hex")
    .toLowerCase();

  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return { valid: false, skipped: false, reason: "Invalid Authorization digest" };
  }

  const valid = crypto.timingSafeEqual(providedBuf, expectedBuf);
  return {
    valid,
    skipped: false,
    reason: valid ? null : "Invalid Authorization digest",
  };
};

module.exports = {
  generateMerchantOrderId,
  getPhonePeAuthToken,
  createPhonePeOrder,
  checkPhonePeOrderStatus,
  verifyWebhookAuthorization,
};
