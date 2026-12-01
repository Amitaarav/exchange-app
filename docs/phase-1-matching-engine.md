# Phase 1 Engineering: Financial Correctness & Matching Core

## Overview
Phase 1 upgrades the matching core (`engine/`) from a float-based prototype to a deterministic, fixed-point matching engine supporting multiple markets, `LIMIT` / `IOC` / `POST_ONLY` order types, and Self-Trade Prevention (STP).

---

## 1. Fixed-Point Arithmetic (`engine/src/trade/fixedPoint.ts`)

### Why IEEE-754 Floats Fail in Exchanges
In JavaScript, `0.1 + 0.2 === 0.30000000000000004`. Over thousands of partial fills and cancellations, sub-cent drift accumulates into negative `locked` balances or un-reconcilable ledger totals.

### Design
- All quantities, prices, and quote costs are scaled to **`BigInt` with `DECIMALS = 8` (`SCALE = 100_000_000n`)**.
- `toScaled(value)` parses decimal strings/numbers without binary float intermediates.
- `mulScaled(a, b)` computes `(a * b) / SCALE` in `BigInt` before converting back with `fromScaled()`.
- `Engine.ts` uses `addNumbersExact`, `subNumbersExact`, and `mulNumbersExact` for every `available` and `locked` balance mutation (`checkAndLockFunds`, `updateBalance`, `CANCEL_ORDER`, `POST_ONLY` rollback, and `IOC` remainder refund).

---

## 2. Orderbook Matching, Order Types & STP (`engine/src/trade/Orderbook.ts`)

```mermaid
flowchart TD
    IN["Incoming Order (LIMIT / IOC / POST_ONLY)"] --> PO{"POST_ONLY and crosses book?"}
    PO -- "Yes" --> REJ["Reject & unlock funds"]
    PO -- "No" --> SORT["Sort opposite book (Asks asc / Bids desc)"]
    SORT --> STP{"stp == CANCEL_TAKER and same userId?"}
    STP -- "Yes" --> STOP["Stop matching (prevent self-trade)"]
    STP -- "No" --> FILL["Match min(remainingOrder, remainingResting) in BigInt"]
    FILL --> REM{"Unfilled remainder > 0?"}
    REM -- "IOC" --> REFUND["Refund unfilled locked funds"]
    REM -- "LIMIT" --> REST["Rest remainder on book & update depth"]
    REM -- "No" --> DONE["Fully filled"]
```

### Key Guarantees
1. **Price-Time Priority**: `matchBid` sorts asks ascending (`a.price - b.price`); `matchAsk` sorts bids descending (`b.price - a.price`).
2. **Order Types**:
   - `LIMIT` (default): Matches crossing liquidity and rests any unfilled remainder.
   - `POST_ONLY`: Checks `wouldCross(order)` before matching; rejects and unlocks funds if it would take liquidity.
   - `IOC` (Immediate-or-Cancel): Fills available liquidity immediately and unlocks any unfilled remainder without resting on the book.
3. **Self-Trade Prevention (`stp: "CANCEL_TAKER"`)**: Halts matching when an incoming order encounters a resting order from the same `userId`.

---

## 3. Multi-Market Registry (`engine/src/trade/markets.ts`)
Replaced the hardcoded `TATA` orderbook in `Engine` with `SUPPORTED_MARKETS` (`TATA_INR`, `SOL_USDC`), each specifying `baseAsset`, `quoteAsset`, `tickSize`, `stepSize`, and `minOrderSize`.

---

## 4. Verification (`engine/src/tests/orderbook.test.ts`)
Added `vitest` unit tests covering:
- Exact fixed-point arithmetic (`0.1 + 0.2 === 0.3`, `0.3 - 0.1 === 0.2`, `19.99 * 3 === 59.97`)
- Price-time priority & partial fills
- `POST_ONLY` rejection on crossing
- `IOC` fill + non-resting remainder
- `CANCEL_TAKER` self-trade prevention

Run locally:
```bash
cd engine
npm test
```
