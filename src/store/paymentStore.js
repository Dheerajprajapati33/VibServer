// Lightweight in-memory store for payment orders and webhook events.
// Note: On free hosting restarts, memory is cleared. You can swap this with
// MongoDB / PostgreSQL / Redis later without changing route handlers.

const MAX_EVENTS = 200;

const orders = new Map();
const webhookEvents = [];

const upsertOrder = (merchantOrderId, patch = {}) => {
  if (!merchantOrderId) {
    return null;
  }

  const existing = orders.get(merchantOrderId) || {
    merchantOrderId,
    createdAt: new Date().toISOString(),
  };

  const updated = {
    ...existing,
    ...patch,
    merchantOrderId,
    updatedAt: new Date().toISOString(),
  };

  orders.set(merchantOrderId, updated);
  return updated;
};

const getOrder = (merchantOrderId) => orders.get(merchantOrderId) || null;

const recordWebhookEvent = (eventRecord) => {
  const entry = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    receivedAt: new Date().toISOString(),
    ...eventRecord,
  };

  webhookEvents.unshift(entry);
  if (webhookEvents.length > MAX_EVENTS) {
    webhookEvents.length = MAX_EVENTS;
  }

  return entry;
};

const getRecentWebhookEvents = (limit = 50) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), MAX_EVENTS);
  return webhookEvents.slice(0, safeLimit);
};

const getStats = () => ({
  ordersCount: orders.size,
  webhookEventsCount: webhookEvents.length,
});

module.exports = {
  upsertOrder,
  getOrder,
  recordWebhookEvent,
  getRecentWebhookEvents,
  getStats,
};
