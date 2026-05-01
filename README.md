# Webhook Orchestrator

> A reliable webhook ingestion and fan-out service. Receives webhooks from upstream
> systems (e-commerce platforms, payment providers) and routes them to multiple
> downstream services with retry, idempotency, and dead-letter handling.

[![Node.js](https://img.shields.io/badge/Node.js-20.x-green)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue)](https://www.typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue)](https://www.postgresql.org)
[![Redis](https://img.shields.io/badge/Redis-7-red)](https://redis.io)
[![Docker](https://img.shields.io/badge/Docker-ready-blue)](https://www.docker.com)
[![Tests](https://img.shields.io/badge/tests-passing-brightgreen)](#testing)

---

## The Problem

Most "webhook integrations" in production look like this:

```
Shopify → Your API → ❌ External API timeout → Lost order
                  → ❌ DB connection error → Customer waits forever
                  → ❌ Code bug → Replay impossible without manual SQL
```

When a $500 order webhook is dropped at 3 AM, you don't want to:
- Hand-replay events from Shopify's UI
- Explain to the founder why orders are missing
- Discover the issue from angry customer emails

This service solves that.

## What It Does

A production-grade webhook layer that sits between upstream events and your
business logic:

- **Receive** — HMAC-verified webhook ingestion with replay protection
- **Persist** — Every event written to Postgres before any processing begins
- **Route** — Fan-out to multiple downstream services (accounting, CRM, warehouse)
- **Retry** — Exponential backoff with jitter for transient failures
- **Recover** — Dead-letter queue with one-click replay for permanent failures
- **Observe** — Structured logs, metrics, and per-event audit trail

## Architecture

```mermaid
flowchart LR
    A[Upstream<br/>e.g. Shopify] -->|POST /webhooks/:source| B[Webhook<br/>Receiver]
    B -->|verify HMAC| B
    B -->|persist event| C[(PostgreSQL)]
    B -->|enqueue| D[Redis Queue<br/>BullMQ]
    D --> E[Processor:<br/>Accounting]
    D --> F[Processor:<br/>CRM]
    D --> G[Processor:<br/>Warehouse]
    E -->|fail| H[(Dead Letter<br/>Queue)]
    F -->|fail| H
    G -->|fail| H
    H -.->|manual replay| D
```

### Why this design?

| Decision | Why |
|---|---|
| **Persist before processing** | Network blips don't lose events. Postgres is the source of truth. |
| **Queue-based fan-out** | Each downstream fails independently. CRM down ≠ accounting down. |
| **HMAC verification** | Prevents spoofed webhooks. Body hash + timestamp window. |
| **Idempotency keys** | Upstream retries don't double-process. Dedup by event ID. |
| **DLQ with replay** | Permanent failures don't disappear. Operator can fix root cause and retry. |

## Quick Start

```bash
# 1. Clone and configure
git clone https://github.com/theekavi/webhook-orchestrator.git
cd webhook-orchestrator
cp .env.example .env

# 2. Boot everything
docker compose up -d

# 3. Run migrations
docker compose exec app npm run db:migrate

# 4. Send a test webhook
./scripts/send-test-webhook.sh

# 5. View results
curl http://localhost:3000/events
```

You'll see the event persisted, queued, processed, and acknowledged across
three downstream services — all in under a second.

## API

### `POST /webhooks/:source`

Receives a webhook from an upstream source (e.g. `shopify`, `stripe`).

**Headers:**
- `X-Webhook-Signature` — HMAC-SHA256 of body using shared secret
- `X-Webhook-Timestamp` — Unix timestamp (5-minute window)

**Response:**
```json
{ "event_id": "evt_abc123", "status": "accepted" }
```

### `GET /events`

Returns recent events with their processing status across downstreams.

### `GET /events/:id`

Detailed view of one event including delivery attempts.

### `POST /events/:id/replay`

Re-enqueue an event from the DLQ.

## Tech Stack

- **Node.js 20** + **TypeScript** — type-safe, modern async
- **Express** — minimal, well-understood HTTP layer
- **PostgreSQL 16** — primary datastore for events and audit trail
- **Redis 7** + **BullMQ** — durable job queue with retry semantics
- **Zod** — runtime schema validation
- **Pino** — structured JSON logging
- **Vitest** — fast, modern testing

## Testing

```bash
npm test                  # all tests
npm run test:unit         # unit tests only
npm run test:integration  # integration tests (requires Docker)
npm run test:coverage     # coverage report
```

Coverage targets: 80%+ on services and processors.

## Project Structure

```
src/
├── config/         # Environment + app configuration
├── db/             # Postgres client, migrations, queries
├── middleware/     # HMAC verification, error handling
├── queue/          # BullMQ setup
│   └── processors/ # Per-downstream processors
├── routes/         # HTTP endpoints
├── services/       # Business logic (event persistence, fan-out)
├── types/          # Shared TypeScript types
└── utils/          # Logger, hashing helpers
```

## What This Demonstrates

This project showcases:

- **API design** — clean REST surface, proper status codes, idempotent writes
- **Async architecture** — queue-based fan-out, no blocking on downstream
- **Reliability patterns** — retry with jitter, DLQ, circuit-break-friendly
- **Security** — HMAC verification, timing-safe comparisons, replay window
- **Observability** — structured logs, request IDs, per-event audit
- **Developer experience** — `docker compose up` and you're running
- **Testing discipline** — unit + integration tests, mocked downstreams

Built as a portfolio piece — but the patterns here mirror real production
systems I've shipped for fintech and e-commerce clients.

## License

MIT — use it, fork it, learn from it.

## Author

**Thee Kavi** — Backend engineer, Bangkok 🇹🇭
[theekavi.dev](https://theekavi.dev) · [github.com/theekavi](https://github.com/theekavi)
