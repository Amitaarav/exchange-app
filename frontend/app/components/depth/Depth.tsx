"use client";

import { useEffect, useState } from "react";
import { getDepth, getTicker, getTrades } from "../../utils/httpClient";
import { BidTable } from "./BidTable";
import { AskTable } from "./AskTable";
import { SignalingManager } from "../../utils/SignalingManager";
import { Trade } from "../../utils/types";

export function Depth({
  market,
  onSelectPrice,
}: {
  market: string;
  onSelectPrice?: (price: string) => void;
}) {
  const [tab, setTab] = useState<"book" | "trades">("book");
  const [bids, setBids] = useState<[string, string][]>([]);
  const [asks, setAsks] = useState<[string, string][]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [price, setPrice] = useState<string>();

  useEffect(() => {
    SignalingManager.getInstance().registerCallback(
      "depth",
      (data: { bids?: [string, string][]; asks?: [string, string][] }) => {
        setBids((originalBids) => {
          const bidsAfterUpdate = [...(originalBids || [])];
          const incomingBids = data.bids || [];

          for (let i = 0; i < bidsAfterUpdate.length; i++) {
            for (let j = 0; j < incomingBids.length; j++) {
              if (bidsAfterUpdate[i][0] === incomingBids[j][0]) {
                bidsAfterUpdate[i][1] = incomingBids[j][1];
                if (Number(bidsAfterUpdate[i][1]) === 0) {
                  bidsAfterUpdate.splice(i, 1);
                  i--;
                }
                break;
              }
            }
          }

          for (let j = 0; j < incomingBids.length; j++) {
            if (
              Number(incomingBids[j][1]) !== 0 &&
              !bidsAfterUpdate.some((x) => x[0] === incomingBids[j][0])
            ) {
              bidsAfterUpdate.push(incomingBids[j]);
            }
          }
          bidsAfterUpdate.sort((x, y) => Number(y[0]) - Number(x[0]));
          return bidsAfterUpdate;
        });

        setAsks((originalAsks) => {
          const asksAfterUpdate = [...(originalAsks || [])];
          const incomingAsks = data.asks || [];

          for (let i = 0; i < asksAfterUpdate.length; i++) {
            for (let j = 0; j < incomingAsks.length; j++) {
              if (asksAfterUpdate[i][0] === incomingAsks[j][0]) {
                asksAfterUpdate[i][1] = incomingAsks[j][1];
                if (Number(asksAfterUpdate[i][1]) === 0) {
                  asksAfterUpdate.splice(i, 1);
                  i--;
                }
                break;
              }
            }
          }

          for (let j = 0; j < incomingAsks.length; j++) {
            if (
              Number(incomingAsks[j][1]) !== 0 &&
              !asksAfterUpdate.some((x) => x[0] === incomingAsks[j][0])
            ) {
              asksAfterUpdate.push(incomingAsks[j]);
            }
          }
          asksAfterUpdate.sort((x, y) => Number(x[0]) - Number(y[0]));
          return asksAfterUpdate;
        });
      },
      `DEPTH-${market}`
    );

    SignalingManager.getInstance().registerCallback(
      "trade",
      (trade: Trade) => {
        setPrice(trade.price);
        setTrades((prev) => [trade, ...prev].slice(0, 35));
      },
      `TRADES-${market}`
    );

    SignalingManager.getInstance().sendMessage({
      method: "SUBSCRIBE",
      params: [`depth@${market}`, `trade@${market}`],
    });

    getDepth(market)
      .then((d) => {
        const sortedBids = [...(d.bids || [])].sort((a, b) => Number(b[0]) - Number(a[0]));
        const sortedAsks = [...(d.asks || [])].sort((a, b) => Number(a[0]) - Number(b[0]));
        setBids(sortedBids);
        setAsks(sortedAsks);
      })
      .catch(() => {});

    getTicker(market)
      .then((t) => setPrice(t.lastPrice))
      .catch(() => {});

    getTrades(market)
      .then((t) => {
        if (Array.isArray(t)) {
          setTrades(t);
          if (t[0]?.price) setPrice(t[0].price);
        }
      })
      .catch(() => {});

    return () => {
      SignalingManager.getInstance().sendMessage({
        method: "UNSUBSCRIBE",
        params: [`depth@${market}`, `trade@${market}`],
      });
      SignalingManager.getInstance().deRegisterCallback("depth", `DEPTH-${market}`);
      SignalingManager.getInstance().deRegisterCallback("trade", `TRADES-${market}`);
    };
  }, [market]);

  const bestAsk = asks[0]?.[0] ? Number(asks[0][0]) : null;
  const bestBid = bids[0]?.[0] ? Number(bids[0][0]) : null;
  const spread = bestAsk !== null && bestBid !== null ? bestAsk - bestBid : null;
  const spreadPct = spread !== null && bestAsk ? (spread / bestAsk) * 100 : null;

  return (
    <div className="flex flex-col h-full bg-[#0b0e14] select-none">
      <div className="flex items-center border-b border-slate-800/80 px-2 pt-2 gap-4">
        <button
          type="button"
          onClick={() => setTab("book")}
          className={`pb-2 text-xs font-medium border-b-2 ui-transition ${
            tab === "book"
              ? "border-sky-400 text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          Order Book
        </button>
        <button
          type="button"
          onClick={() => setTab("trades")}
          className={`pb-2 text-xs font-medium border-b-2 ui-transition ${
            tab === "trades"
              ? "border-sky-400 text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          Recent Trades
        </button>
      </div>

      {tab === "book" ? (
        <div className="flex flex-col flex-1 overflow-hidden">
          <TableHeader />
          <div className="flex-1 overflow-y-auto">
            <AskTable asks={asks} onSelectPrice={onSelectPrice} />
            <div className="flex items-center justify-between px-3 py-1.5 my-1 border-y border-slate-800/80 bg-[#11151f] tabular-nums">
              <span className="text-sm font-semibold text-white">
                {price ? Number(price).toFixed(2) : "—"}
              </span>
              {spread !== null && (
                <span className="text-xs text-slate-400">
                  Spread {spread.toFixed(2)} ({spreadPct?.toFixed(2)}%)
                </span>
              )}
            </div>
            <BidTable bids={bids} onSelectPrice={onSelectPrice} />
          </div>
        </div>
      ) : (
        <div className="flex flex-col flex-1 overflow-hidden">
          <div className="flex justify-between px-3 py-1.5 text-xs text-slate-400 border-b border-slate-800/60">
            <span>Price</span>
            <span>Size</span>
            <span>Time</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            {trades.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">No recent trades yet</p>
            ) : (
              trades.map((t, i) => (
                <div
                  key={`${t.id}-${i}`}
                  onClick={() => onSelectPrice?.(t.price)}
                  className="flex justify-between px-3 py-1 text-xs tabular-nums cursor-pointer hover-row"
                >
                  <span className={t.isBuyerMaker ? "text-[#ea383b]" : "text-[#00c278]"}>
                    {Number(t.price).toFixed(2)}
                  </span>
                  <span className="text-slate-200">{Number(t.quantity).toFixed(2)}</span>
                  <span className="text-slate-400">
                    {new Date(t.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function TableHeader() {
  return (
    <div className="flex justify-between px-3 py-1.5 text-xs text-slate-400 border-b border-slate-800/60">
      <span>Price</span>
      <span>Size</span>
      <span>Total</span>
    </div>
  );
}