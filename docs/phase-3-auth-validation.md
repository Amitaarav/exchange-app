gi# Phase 3 Engineering: Authentication, Validation & Rate Limiting

## Overview
Phase 3 secures the HTTP API gateway (`api/`) with zero-dependency cryptography (`crypto`), request validation, and sliding-window rate limiting.

---

## 1. Authentication (`api/src/middleware/auth.ts`, `api/src/routes/auth.ts`)

### Dual-Mode Auth
1. **Web Clients (HS256 JWT)**:
   - `POST /api/v1/auth/register` hashes passwords with per-user 16-byte random salt via `crypto.scryptSync` and stores `salt:hash` in PostgreSQL `users`.
   - `POST /api/v1/auth/login` verifies credentials with `crypto.timingSafeEqual` and issues a signed HS256 JWT (`Authorization: Bearer <token>`).
2. **Algorithmic Traders / Market Makers (HMAC-SHA256 API Keys)**:
   - Clients send `x-api-key`, `x-timestamp` (30-second replay window), and `x-signature = HMAC_SHA256(secret, timestamp + method + originalUrl + body)`.
3. **Local Dev Compatibility (`DEMO_MODE`)**:
   - When `DEMO_MODE !== "false"`, unauthenticated local requests fall back to `req.body.userId` / `req.query.userId` / `"1"`. In production (`DEMO_MODE=false`), missing/invalid credentials return `401 Unauthorized`.

---

## 2. Input Validation (`api/src/middleware/validate.ts`)
- `validateCreateOrder` rejects malformed market symbols, non-positive `price` or `quantity`, invalid `side` (`buy` / `sell`), and unsupported `orderType` (`LIMIT`, `IOC`, `POST_ONLY`) or `stp` (`NONE`, `CANCEL_TAKER`) before pushing anything to Redis.
- `validateCancelOrder` requires non-empty `orderId` and valid `market`.

---

## 3. Rate Limiting (`api/src/middleware/rateLimit.ts`)
- Enforces `120 requests / 10s` per authenticated `userId` (or client IP) across all `/api/v1/*` routes.
- Emits `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `429 Too Many Requests` with `Retry-After`.
