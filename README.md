# VibServer — PhonePe Checkout v2 Webhook & Payment Server

Lightweight Node.js + Express backend for **Vibrantiq** to receive **PhonePe Checkout v2 webhooks**, verify signatures, create payment orders, and check payment status. Ready to deploy on **Render**.

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | Basic service info |
| `GET` | `/health` | Health check (used by Render) |
| `POST` | `/webhook/phonepe` | **PhonePe Webhook URL** (verifies SHA-256 `Authorization` header if username/password set) |
| `GET` | `/webhook/phonepe/events` | View recent received webhook events (protected by `x-admin-key` header if `ADMIN_API_KEY` is set) |
| `POST` | `/api/payments/create` | Create a PhonePe Checkout v2 order from the server |
| `GET` | `/api/payments/status/:merchantOrderId` | Check payment status (uses webhook state when terminal, otherwise PhonePe live status API) |
| `GET` | `/api/payments/callback` | Simple redirect landing page after PhonePe checkout |

---

## 1. Local Setup

```bash
cd D:\anklegaming\VibServer
npm install
copy .env.example .env
# Fill in your PhonePe credentials in .env
npm run dev
```

Check locally:
- `http://localhost:5000/health`
- `http://localhost:5000/webhook/phonepe` (POST)

---

## 2. Deploy on Render (Step-by-Step)

1. **Push `VibServer` to a GitHub repo** (keep it separate from the app or as its own repo):
   ```bash
   cd D:\anklegaming\VibServer
   git init
   git add .
   git commit -m "Initial VibServer PhonePe webhook backend"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. **Create a Web Service on Render**:
   - Go to [Render Dashboard](https://dashboard.render.com/) -> **New +** -> **Web Service** (or **Blueprint** to auto-read `render.yaml`).
   - Connect your GitHub repo.
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Health Check Path: `/health`
3. **Add Environment Variables** in Render -> **Environment**:
   - `NODE_ENV` = `production`
   - `PHONEPE_CLIENT_ID` = *(your PhonePe Client ID)*
   - `PHONEPE_CLIENT_VERSION` = `1`
   - `PHONEPE_CLIENT_SECRET` = *(your PhonePe Client Secret)*
   - `PHONEPE_BASE_URL` = `https://api.phonepe.com/apis/pg` *(use `https://api-preprod.phonepe.com/apis/pg-sandbox` for sandbox)*
   - `PHONEPE_AUTH_URL` = `https://api.phonepe.com/apis/identity-manager/v1/oauth/token` *(sandbox: `https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token`)*
   - `PHONEPE_REDIRECT_URL` = `https://<your-render-service>.onrender.com/api/payments/callback`
   - `PHONEPE_WEBHOOK_USERNAME` = *(create a strong username, same in PhonePe Dashboard)*
   - `PHONEPE_WEBHOOK_PASSWORD` = *(create a strong password, same in PhonePe Dashboard)*
   - `ADMIN_API_KEY` = *(optional random secret to protect `/webhook/phonepe/events`)*
4. **Deploy** and note your Render URL, e.g.:
   `https://vibserver-phonepe-webhook.onrender.com`

---

## 3. Configure Webhook in PhonePe Dashboard

1. Open **PhonePe Business Dashboard** -> **Developer Settings** -> **Webhooks**.
2. Set **Webhook URL**:
   ```
   https://<your-render-service>.onrender.com/webhook/phonepe
   ```
3. Set the **exact same Username & Password** you put in Render (`PHONEPE_WEBHOOK_USERNAME` and `PHONEPE_WEBHOOK_PASSWORD`).
   - PhonePe sends `Authorization: SHA256(username:password)` on every webhook call, and this server verifies it automatically using constant-time comparison.
4. Select payment events (e.g., `checkout.order.completed`, `checkout.order.failed`).
5. Save and trigger a test webhook. Check `GET /webhook/phonepe/events` (with header `x-admin-key: <ADMIN_API_KEY>`) or Render **Logs** to confirm it arrived.

---

## Notes
- Orders and webhook events are stored **in memory** right now (resets when Render restarts or sleeps on the free tier). You can plug in MongoDB/PostgreSQL/Redis in `src/store/paymentStore.js` whenever needed.
- Never commit your `.env` file.
