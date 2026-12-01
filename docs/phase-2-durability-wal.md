# Phase 2 Engineering: Durability, Crash Recovery & Write-Ahead Log

## Overview
Phase 2 hardens the matching engine (`engine/`) against mid-write snapshot corruption and state loss between 3-second snapshot intervals by introducing an append-only **Write-Ahead Log (WAL)**, **atomic snapshot rotation**, and **graceful shutdown persistence**.

---

## 1. Atomic Snapshot Persistence (`engine/src/trade/Engine.ts`)

### Problem
Writing directly to `./snapshot.json` via `fs.writeFileSync` is not atomic: a crash or power loss mid-write leaves a truncated, unparseable JSON file.

### Solution
1. Serialize `{ lastSequenceId, orderbooks, balances }` to `./snapshot.tmp.json`.
2. Atomically replace `./snapshot.json` via `fs.renameSync("./snapshot.tmp.json", "./snapshot.json")`.
3. Truncate `./wal.ndjson` only after the rename succeeds.

---

## 2. Write-Ahead Log & Deterministic Replay (`engine/src/trade/wal.ts`)

```mermaid
sequenceDiagram
    participant API as "API / Redis Queue"
    participant ENG as "Matching Engine"
    participant WAL as "wal.ndjson"
    participant SNAP as "snapshot.json"

    API->>ENG: CREATE_ORDER / CANCEL_ORDER / ON_RAMP
    ENG->>WAL: Append {seq, timestamp, message}
    ENG->>ENG: Mutate Orderbook & Balances
    Note over ENG,SNAP: Every 3s or on SIGINT/SIGTERM
    ENG->>SNAP: Write snapshot.tmp.json -> rename to snapshot.json
    ENG->>WAL: Truncate wal.ndjson
```

### Crash Recovery Protocol
1. On startup (when `WITH_SNAPSHOT=true`), `Engine` loads `snapshot.json` and restores `orderbooks`, `balances`, and `lastSequenceId`.
2. `wal.readAfter(lastSequenceId)` scans `wal.ndjson` (ignoring any truncated trailing line from a mid-append crash) and returns all entries with `seq > lastSequenceId`.
3. `Engine` sets `this.isReplaying = true` and replays each pending entry through `process()`.
4. While `isReplaying` is `true`, outbound side effects (`updateDbOrders`, `createDbTrades`, `publishWsTrades`, `publishWsTicker`, `publisWsDepthUpdates`, `sendUpdatedDepthAt`) are suppressed so recovery does not emit duplicate DB rows or WebSocket messages.

---

## 3. Graceful Shutdown (`engine/src/index.ts`)
Both `SIGINT` and `SIGTERM` handlers invoke `engine.saveSnapshot()` before closing the Redis connection and exiting.
