# DueFlow — developer starter

A modern receivables dashboard plus a Node.js/PostgreSQL API and scheduled reminder automation.

## Included

- Modern responsive dashboard UI (`public/index.html`)
- Customer and invoice API endpoints
- Password registration/login with bcrypt and JWT
- PostgreSQL data model via Prisma
- Daily reminder scheduler (default: 9:00 AM, Asia/Kolkata)
- Reminder escalation stages: 2 days before due, due date, 1–3 days overdue, 4–7 days overdue, and 7+ days overdue
- Idempotency key prevents duplicate reminder records for the same invoice/day/stage
- WhatsApp Cloud API adapter for approved template messages
- Dry-run mode enabled by default
- CSV export from the front-end demo

## Requirements

- Node.js 20+
- PostgreSQL database
- Meta WhatsApp Business Cloud API credentials and an approved template before enabling real sending

## Run locally

```bash
npm install
cp .env.example .env
```

Edit `.env` and set:
- `DATABASE_URL`
- `JWT_SECRET` (use a long random secret, at least 32 characters)
- Keep `AUTOMATION_DRY_RUN=true` initially.

Then:

```bash
npm run db:generate
npm run db:migrate
npm run dev
```

Open http://localhost:4000

Health check: http://localhost:4000/api/health

## Automation behavior

The scheduler checks unpaid invoices using `AUTOMATION_CRON` and `AUTOMATION_TIMEZONE`.

Default schedule:
```env
AUTOMATION_CRON=0 9 * * *
AUTOMATION_TIMEZONE=Asia/Kolkata
AUTOMATION_DRY_RUN=true
```

Reminder stage selection:
- 2 days before due date: `PRE_DUE`
- Due date: `DUE_TODAY`
- 1–3 days overdue: `OVERDUE_1_3`
- 4–7 days overdue: `OVERDUE_4_7`
- More than 7 days overdue: `OVERDUE_7_PLUS`

The reminder log uses a unique idempotency key, so a repeated scheduler run will not create duplicate sends for the same invoice/date/stage.

### Enable WhatsApp (after testing)

1. Create a Meta Business app and connect a WhatsApp Business phone number.
2. Create and get approval for a WhatsApp message template named in `WHATSAPP_TEMPLATE_NAME`.
3. Ensure the approved template body has five variables matching the parameters sent by `server/src/whatsapp.js`: customer name, business name, amount, due date, invoice number.
4. Set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, template name, language, and API version in the server environment.
5. Test with a permitted recipient and keep dry-run enabled until the logs and template are verified.
6. Set `AUTOMATION_DRY_RUN=false` only when you are ready for real messages and have the required customer consent.

## API overview

All routes except `/api/health` and `/api/auth/*` require:
`Authorization: Bearer <JWT>`

- `POST /api/auth/register` — `{ name, email, password }`
- `POST /api/auth/login` — `{ email, password }`
- `GET /api/me`
- `GET /api/customers`
- `POST /api/customers` — `{ name, phone, email?, company? }`
- `PATCH /api/customers/:id`
- `GET /api/invoices`
- `POST /api/invoices` — `{ customerId, invoiceNo, description?, amountPaise, dueDate: "YYYY-MM-DD" }`
- `PATCH /api/invoices/:id/paid`
- `GET /api/reminders`
- `POST /api/automation/run` — development-only manual trigger

Amounts are stored as integer paise to avoid floating-point currency errors.

## Deployment notes

Deploy the Node service to Render, Railway, Fly.io, or another Node host and use managed PostgreSQL (for example Neon, Supabase, or Railway).

Set all `.env.example` values as environment variables in the hosting provider. Run `npm run db:deploy` as a release/pre-deploy command. Use one always-on worker instance for the in-process cron scheduler, or move the scheduler into a dedicated worker/queue before horizontally scaling. Do not run multiple cron instances without a distributed lock/queue.

## Important production work still required

This is a development-ready foundation, not a fully audited production SaaS. Before handling real customer data or money:
- Connect the existing HTML UI to the API (the included UI is still a browser-local demo).
- Add email verification, password reset, refresh-token/session revocation, and MFA as appropriate.
- Add per-user business settings and role/permission controls.
- Add webhook signature validation and payment provider integration for actual payment confirmation.
- Add a consent and opt-out workflow for WhatsApp reminders.
- Add retries/backoff, dead-letter handling, delivery receipts, monitoring and alerting.
- Add automated tests, database backups, privacy policy, terms, and security review.
- Use HTTPS and a managed secrets store.

The demo UI does not send real WhatsApp messages or process payments. No payment credentials or API secrets are included.
