const { config, isMainBackendConfigured } = require("../config/env");

// Maps app display titles to the exact PlanName values stored in the main backend DB.
const PLAN_NAME_ALIASES = {
  "daily plan": "1 Day",
  "1 day": "1 Day",
  "monthly plan": "1 Month",
  "1 month": "1 Month",
  "six month plan": "6 month",
  "6 month": "6 month",
  "6 months": "6 month",
  "yearly plan": "1 Year",
  "1 year": "1 Year",
};

const normalizeSubscriptionName = (rawName = "") => {
  const trimmed = String(rawName || "").trim();
  if (!trimmed) return "";
  return PLAN_NAME_ALIASES[trimmed.toLowerCase()] || trimmed;
};

const activateSubscriptionInMainBackend = async ({
  phone,
  subscriptionName,
  utrNumber,
}) => {
  if (!config.mainBackend.autoActivate) {
    return { attempted: false, activated: false, reason: "auto_activate_disabled" };
  }

  if (!isMainBackendConfigured()) {
    return {
      attempted: false,
      activated: false,
      reason: "MAIN_BACKEND_TOKEN_not_configured",
    };
  }

  const cleanPhone = String(phone || "").trim();
  const normalizedPlan = normalizeSubscriptionName(subscriptionName);
  const cleanUtr = String(utrNumber || "").trim();

  if (!cleanPhone || !normalizedPlan || !cleanUtr) {
    return {
      attempted: false,
      activated: false,
      reason: "missing_phone_plan_or_utr",
      phone: cleanPhone,
      subscriptionName: normalizedPlan,
      utrNumber: cleanUtr,
    };
  }

  const body = new URLSearchParams({
    token: config.mainBackend.token,
    Phone: cleanPhone,
    SubscriptionName: normalizedPlan,
    UTRNumber: cleanUtr,
  }).toString();

  const url = `${config.mainBackend.baseUrl}/InsertSubscription`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json, text/plain, */*",
    },
    body,
  });

  const text = await response.text().catch(() => "");

  if (!response.ok) {
    return {
      attempted: true,
      activated: false,
      statusCode: response.status,
      phone: cleanPhone,
      subscriptionName: normalizedPlan,
      utrNumber: cleanUtr,
      response: text.slice(0, 500),
    };
  }

  return {
    attempted: true,
    activated: true,
    statusCode: response.status,
    phone: cleanPhone,
    subscriptionName: normalizedPlan,
    utrNumber: cleanUtr,
    response: text.slice(0, 500),
  };
};

module.exports = {
  normalizeSubscriptionName,
  activateSubscriptionInMainBackend,
};
