"use client";

import { useEffect, useRef, useState } from "react";
import { CandlePoint, ChartManager } from "../utils/ChartManager";
import { getKlines, getTrades } from "../utils/httpClient";
import { SignalingManager } from "../utils/SignalingManager";
import { KLine, Trade } from "../utils/types";

type Interval = "1m" | "1h" | "1w";

const INTERVAL_SECONDS: Record<Interval, number> = {
  "1m": 60,
  "1h": 3600,
  "1w": 604800,
};

const LOOKBACK_SECONDS: Record<Interval, number> = {
  "1m": 60 * 60 * 6,
  "1h": 60 * 60 * 24 * 7,
  "1w": 60 * 60 * 24 * 180,
};

export function TradeView({ market }: { market: string }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartManagerRef = useRef<ChartManager | null>(null);
  const [interval, setInterval] = useState<Interval>("1m");
  const [loading, setLoading] = useState(true);
  const [hasCandles, setHasCandles] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      setLoading(true);
      const nowSec = Math.floor(Date.now() / 1000);
      const startSec = nowSec - LOOKBACK_SECONDS[interval];

      let klineData: KLine[] = [];
      try {
        klineData = await getKlines(market, interval, startSec, nowSec);
      } catch {
        klineData = [];
      }

      let candles: CandlePoint[] = (Array.isArray(klineData) ? klineData : []).map((x) => ({
        open: parseFloat(x.open),
        high: parseFloat(x.high),
        low: parseFloat(x.low),
        close: parseFloat(x.close),
        timestamp: new Date(x.end).getTime(),
      }));

      // Fallback: if materialized views haven't populated yet, build initial buckets from recent trades
      if (candles.length === 0) {
        try {
          const recentTrades = await getTrades(market);
          if (Array.isArray(recentTrades) && recentTrades.length > 0) {
            const buckets = new Map<number, CandlePoint>();
            const stepMs = INTERVAL_SECONDS[interval] * 1000;
            for (const t of [...recentTrades].reverse()) {
              const p = parseFloat(t.price);
              if (!Number.isFinite(p) || p <= 0) continue;
              const bucketTs = Math.floor(t.timestamp / stepMs) * stepMs;
              const existing = buckets.get(bucketTs);
              if (!existing) {
                buckets.set(bucketTs, { open: p, high: p, low: p, close: p, timestamp: bucketTs });
              } else {
                existing.high = Math.max(existing.high, p);
                existing.low = Math.min(existing.low, p);
                existing.close = p;
              }
            }
            candles = Array.from(buckets.values());
          }
        } catch {
          // ignore
        }
      }

      if (cancelled || !chartRef.current) return;

      if (chartManagerRef.current) {
        chartManagerRef.current.destroy();
        chartManagerRef.current = null;
      }

      setHasCandles(candles.length > 0);
      const chartManager = new ChartManager(chartRef.current, candles, {
        background: "#0b0e14",
        color: "#f4f4f6",
      });
      chartManagerRef.current = chartManager;
      setLoading(false);
    };

    init();

    const callbackId = `CHART-${market}-${interval}`;
    SignalingManager.getInstance().registerCallback(
      "trade",
      (trade: Trade) => {
        const price = parseFloat(trade.price);
        if (Number.isFinite(price) && price > 0) {
          setHasCandles(true);
          chartManagerRef.current?.updateFromTrade(
            price,
            trade.timestamp || Date.now(),
            INTERVAL_SECONDS[interval]
          );
        }
      },
      callbackId
    );
    SignalingManager.getInstance().sendMessage({
      method: "SUBSCRIBE",
      params: [`trade@${market}`],
    });

    return () => {
      cancelled = true;
      SignalingManager.getInstance().deRegisterCallback("trade", callbackId);
      SignalingManager.getInstance().sendMessage({
        method: "UNSUBSCRIBE",
        params: [`trade@${market}`],
      });
    };
  }, [market, interval]);

  return (
    <div className="flex flex-col flex-1 bg-[#0b0e14] relative">
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/80">
        <div className="flex items-center gap-1">
          {(["1m", "1h", "1w"] as Interval[]).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setInterval(tf)}
              className={`px-2.5 py-1 rounded text-xs font-medium ui-transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-500 ${
                interval === tf
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 tabular-nums">
          Live Candlestick · {market.replace("_", "/")}
        </span>
      </div>

      <div className="relative flex-1 min-h-[460px]">
        <div ref={chartRef} className="w-full h-[480px]" />
        {loading && (
          <div className="absolute inset-0 bg-[#0b0e14]/80 flex items-center justify-center pointer-events-none">
            <div className="w-48 h-2 rounded bg-slate-800 animate-pulse" />
          </div>
        )}
        {!loading && !hasCandles && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <p className="text-xs text-slate-500">
              Waiting for trades on {market.replace("_", "/")} to render candles…
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
