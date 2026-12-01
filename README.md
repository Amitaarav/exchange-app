# High-Frequency Orderbook Exchange

A full-stack, event-driven cryptocurrency & asset exchange featuring a single-threaded fixed-point matching engine, Redis command queuing & Pub/Sub fan-out, TimescaleDB candlestick aggregation, WebSocket streaming, and a Next.js trading terminal.

---

## System Architecture

```mermaid
flowchart LR
    FE["Frontend (Next.js :3002)"]
    MM["Market Maker Bot"]
    API["API Gateway (Express :3000)"]
    WS["WebSocket Server (:3001)"]
    ENG["Matching Engine (In-Memory Orderbook & Balances)"]
    WAL["WAL & Atomic Snapshot (wal.ndjson / snapshot.json)"]
    DBW["DB Worker & Cron"]
    TS["PostgreSQL / TimescaleDB (:5433)"]

    subgraph Redis["Redis (:6379)"]
        Q_MSG["List: messages"]
        Q_DB["List: db_processor"]
        PS_REPLY["Pub/Sub: clientId"]
        PS_STREAM["Pub/Sub: depth@*, trade@*, ticker@*"]
    end

    FE -- "HTTPS REST" --> API
    MM -- "HTTPS REST" --> API
    FE <-- "WebSocket" --> WS

    API -- "LPUSH" --> Q_MSG
    API <-- "SUBSCRIBE" --> PS_REPLY
    API -- "SQL (auth, klines, trades)" --> TS

    ENG -- "RPOP" --> Q_MSG
    ENG -- "Append / Rotate" --> WAL
    ENG -- "PUBLISH" --> PS_REPLY
    ENG -- "PUBLISH" --> PS_STREAM
    ENG -- "LPUSH" --> Q_DB

    WS <-- "SUBSCRIBE" --> PS_STREAM

    DBW -- "RPOP" --> Q_DB
    DBW -- "Upsert orders/trades & REFRESH klines" --> TS
```

### Service Responsibilities
- **`api/` (Port `3000`)**: Stateless Express gateway handling authentication, input validation, rate limiting, and routing. Uses `RedisManager.sendAndAwait()` to push commands to Redis and await the engine's reply on a per-request `clientId` Pub/Sub channel.
- **`engine/`**: Single-threaded deterministic matching core holding active orderbooks (`TATA_INR`, `SOL_USDC`) and user balances in memory. Processes commands sequentially from Redis `"messages"`, logs mutations to a Write-Ahead Log, emits real-time market events, and queues persistence jobs.
- **`websockets/` (Port `3001`)**: Stateful `ws` server multiplexing Redis Pub/Sub streams (`depth@*`, `trade@*`, `ticker@*`) to subscribed clients via `UserManager` and `SubscriptionManager`.
- **`db/`**: Asynchronous consumer reading `"db_processor"` from Redis to persist trades and order updates into PostgreSQL/TimescaleDB, plus a periodic cron refreshing `1m`, `1h`, and `1w` OHLCV materialized views.
- **`market-maker/`**: Automated liquidity bot maintaining bid/ask depth and executing periodic spread-crossing trades on `TATA_INR`.
- **`frontend/` (Port `3002`)**: Next.js 14 trading terminal with live `lightweight-charts` candlesticks, orderbook depth, recent trades, open orders management, and inline INR deposits.

---

## How Order Execution Works

```mermaid
sequenceDiagram
    actor User
    participant FE as "Frontend (:3002)"
    participant API as "API Server (:3000)"
    participant Redis as "Redis (:6379)"
    participant Engine as "Matching Engine"
    participant WS as "WebSocket Server (:3001)"
    participant DBW as "DB Worker"
    participant TS as "TimescaleDB (:5433)"

    User->>FE: Submit Buy/Sell Order
    FE->>API: POST /api/v1/order
    API->>API: Auth + Rate Limit + Validate
    API->>Redis: SUBSCRIBE clientId
    API->>Redis: LPUSH messages {clientId, CREATE_ORDER}
    Engine->>Redis: RPOP messages
    Engine->>Engine: Append WAL -> Lock funds -> Match -> Update balances
    Engine->>Redis: PUBLISH clientId (ORDER_PLACED)
    Redis-->>API: Deliver ORDER_PLACED
    API->>Redis: UNSUBSCRIBE clientId
    API-->>FE: HTTP 200 {orderId, executedQty, fills}

    par Real-Time Broadcast
        Engine->>Redis: PUBLISH depth@market, trade@market, ticker@market
        Redis-->>WS: Fan-out to subscribed clients
        WS-->>FE: Update Order Book, Recent Trades & Live Candles
    and Async Persistence
        Engine->>Redis: LPUSH db_processor (TRADE_ADDED, ORDER_UPDATE)
        DBW->>Redis: RPOP db_processor
        DBW->>TS: Insert trades / Upsert orders
    end
```

---

## Engineering Measures & Reliability

### 1. Financial Correctness & Matching
- **Fixed-Point `BigInt` Arithmetic (`engine/src/trade/fixedPoint.ts`)**: All quantities, prices, and quote calculations are scaled to `1e8` (`BigInt`) before matching, locking, settling, or cancelling—eliminating IEEE-754 floating-point drift.
- **Price-Time Priority & Order Types (`engine/src/trade/Orderbook.ts`)**: Asks sort ascending and bids sort descending on match; supports `LIMIT`, `IOC` (Immediate-or-Cancel with automatic remainder refund), and `POST_ONLY` (rejected before matching if it would cross the spread).
- **Self-Trade Prevention (`CANCEL_TAKER`)**: Halts matching when an incoming order encounters a resting order from the same `userId`.
- **Multi-Market Registry (`engine/src/trade/markets.ts`)**: Configurable market definitions (`TATA_INR`, `SOL_USDC`) with `tickSize`, `stepSize`, and `minOrderSize`.

### 2. Durability & Crash Recovery
- **Write-Ahead Log (`engine/src/trade/wal.ts`)**: Mutating commands (`CREATE_ORDER`, `CANCEL_ORDER`, `ON_RAMP`) are appended to `wal.ndjson` with a monotonic `seq` ID.
- **Atomic Snapshots (`engine/src/trade/Engine.ts`)**: Every 3 seconds (and on `SIGINT`/`SIGTERM`), state is written to `snapshot.tmp.json`, atomically renamed to `snapshot.json`, and the WAL is truncated.
- **Deterministic Replay**: On startup with `WITH_SNAPSHOT=true`, the engine restores `snapshot.json` and replays any WAL entries with `seq > lastSequenceId` while suppressing duplicate Redis/DB emissions (`isReplaying`).

### 3. Security, Auth & Infrastructure Hardening
- **Dual Authentication (`api/src/middleware/auth.ts`)**:
  - **Web**: HS256 JWTs with salted `scrypt` password hashing and `timingSafeEqual` verification (`/api/v1/auth/register`, `/api/v1/auth/login`).
  - **Bots / API**: HMAC-SHA256 request signing (`x-api-key`, `x-timestamp`, `x-signature`) with a 30-second replay window (`DEMO_MODE` allows unauthenticated local testing).
- **Validation & Rate Limiting**: Strict payload checks (`validateCreateOrder`, `validateCancelOrder`) and a sliding-window rate limiter (`120 req / 10s` per user/IP with `429 Retry-After`).
- **Container Hardening (`docker/docker-compose.yml`)**: Localhost-only port bindings (`127.0.0.1`), `no-new-privileges:true`, read-only Redis with AOF persistence, and `pg_isready` / `redis-cli ping` health checks.

### 4. Persistence & Time-Series Aggregation
- **PostgreSQL Schema (`db/src/seed-db.ts`)**: `users`, `orders`, `trades`, `transfers`, and TimescaleDB hypertable `tata_prices` with `klines_1m`, `klines_1h`, and `klines_1w` materialized views.
- **Idempotent DB Consumer (`db/src/index.ts`)**: Inserts trades with `ON CONFLICT (id) DO NOTHING`, upserts order execution status (`OPEN` / `PARTIAL` / `FILLED`), and sleeps `100ms` when idle.

### 5. Real-Time Streaming & Frontend Resilience
- **WebSocket Heartbeats (`websockets/src/index.ts`)**: 30-second `ping`/`pong` checks terminate dead sockets and clean up Redis subscriptions automatically.
- **Auto-Reconnect & Replay (`frontend/app/utils/SignalingManager.ts`)**: Exponential backoff (`1s → 15s`) on disconnect with automatic re-subscription of active channels on `onopen`.
- **GPU-Composited UI & Live Candles**: Orderbook depth bars animate via `transform: scaleX(...)` (`prefers-reduced-motion` aware), and `ChartManager.ts` aggregates live `trade@*` ticks into active candlestick buckets (`1m`, `1h`, `1w`).

---

## Project Structure

```text
exchange-app/
├── api/            # Express HTTP gateway, auth, validation, rate limiting
├── engine/         # Fixed-point matching engine, WAL, snapshots, Vitest suite
├── websockets/     # WebSocket fan-out server with 30s heartbeats
├── db/             # TimescaleDB schema, DB worker, materialized view cron
├── market-maker/   # Automated liquidity & spread-crossing bot
├── frontend/       # Next.js 14 trading terminal
├── docker/         # Hardened Docker Compose for TimescaleDB & Redis
├── docs/           # Detailed engineering notes
└── .github/        # GitHub Actions CI workflow
```

---

## Local Setup & Running

### Prerequisites
- Node.js v18+
- Docker & Docker Compose

### 1. Start Infrastructure & Seed Database
```bash
cd docker
docker compose up -d

cd ../db
npm install
npm run seed:db
```

### 2. Run Services (Separate Terminals)
```bash
# 1. Matching Engine
cd engine && npm install && npm run dev

# 2. DB Worker & Kline View Refresher
cd db && npm run dev
cd db && npm run refresh:views

# 3. API Server (http://localhost:3000)
cd api && npm install && npm run dev

# 4. WebSocket Server (ws://localhost:3001)
cd websockets && npm install && npm run dev

# 5. Market Maker (optional liquidity on TATA_INR)
cd market-maker && npm install && npm run dev

# 6. Frontend (http://localhost:3002)
cd frontend && npm install && npx next dev -p 3002
```

Open `http://localhost:3002/trade/TATA_INR` in your browser.

### 3. Run Unit Tests
```bash
cd engine
npm test
```

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Service health & uptime probe |
| POST | `/api/v1/auth/register` | Register user and issue JWT |
| POST | `/api/v1/auth/login` | Authenticate user and issue JWT |
| POST | `/api/v1/onramp` | Credit user balance |
| POST | `/api/v1/order` | Place order (`LIMIT`, `IOC`, `POST_ONLY`) |
| DELETE | `/api/v1/order` | Cancel open order & unlock funds |
| GET | `/api/v1/order/open` | List open orders for user & market |
| GET | `/api/v1/depth?symbol=TATA_INR` | Current orderbook depth |
| GET | `/api/v1/trades?symbol=TATA_INR` | Recent executed trades |
| GET | `/api/v1/klines?symbol=TATA_INR&interval=1m&startTime=...&endTime=...` | Historical OHLCV candles (`1m`, `1h`, `1w`) |
| GET | `/api/v1/tickers` | Latest market tickers |
| GET | `/api/v1/balance?userId=1` | User available & locked balances |
