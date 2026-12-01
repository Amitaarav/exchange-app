# Phase 4 Engineering: Persistence, Order History & Database Schema

## Overview
Phase 4 expands PostgreSQL + TimescaleDB (`db/`) from a price-only table to a persistent store for users, orders, trades, and transfers, with idempotent writes in the DB worker.

---

## 1. Entity-Relationship Schema (`db/src/seed-db.ts`)

```mermaid
erDiagram
    users {
        serial id PK
        text email UK
        text password_hash
        timestamptz created_at
    }
    orders {
        text order_id PK
        text market
        text side
        float8 price
        float8 quantity
        float8 executed_qty
        text status
        timestamptz updated_at
    }
    trades {
        text id PK
        text market
        float8 price
        float8 quantity
        float8 quote_quantity
        boolean is_buyer_maker
        timestamptz executed_at
    }
    transfers {
        serial id PK
        text user_id
        text asset
        float8 amount
        text type
        text status
        text idempotency_key UK
        timestamptz created_at
    }
    tata_prices {
        timestamptz time
        float8 price
        float8 volume
        varchar currency_code
    }
```

---

## 2. Idempotent DB Consumer (`db/src/index.ts`)
- **`TRADE_ADDED`**: Inserts into `tata_prices` (feeding `klines_1m`, `klines_1h`, `klines_1w` materialized views) and into `trades` with `ON CONFLICT (id) DO NOTHING`.
- **`ORDER_UPDATE`**:
  - Incoming taker orders carry full metadata (`market`, `side`, `price`, `quantity`) and are upserted into `orders` (`OPEN` / `PARTIAL` / `FILLED`).
  - Resting maker fills carry `(orderId, executedQty)` and increment `executed_qty` in place, transitioning `status` to `PARTIAL` or `FILLED`.
