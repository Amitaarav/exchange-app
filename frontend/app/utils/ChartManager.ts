import {
  ColorType,
  createChart as createLightWeightChart,
  CrosshairMode,
  ISeriesApi,
  UTCTimestamp,
} from "lightweight-charts";

export interface CandlePoint {
  open: number;
  high: number;
  low: number;
  close: number;
  timestamp: number; // ms
}

export class ChartManager {
  private candleSeries: ISeriesApi<"Candlestick">;
  private lastBucketSec: number = 0;
  private chart: any;
  private currentBar: {
    open: number;
    high: number;
    low: number;
    close: number;
  } | null = null;

  constructor(
    ref: any,
    initialData: CandlePoint[],
    layout: { background: string; color: string }
  ) {
    const chart = createLightWeightChart(ref, {
      autoSize: true,
      overlayPriceScales: {
        ticksVisible: true,
        borderVisible: true,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      timeScale: {
        timeVisible: true,
        secondsVisible: true,
        borderColor: "#1e2330",
      },
      rightPriceScale: {
        visible: true,
        ticksVisible: true,
        entireTextOnly: true,
        borderColor: "#1e2330",
      },
      grid: {
        horzLines: {
          color: "#151924",
          visible: true,
        },
        vertLines: {
          color: "#151924",
          visible: true,
        },
      },
      layout: {
        background: {
          type: ColorType.Solid,
          color: layout.background,
        },
        textColor: "#94a3b8",
      },
    });
    this.chart = chart;
    this.candleSeries = chart.addCandlestickSeries({
      upColor: "#00c278",
      downColor: "#ea383b",
      borderVisible: false,
      wickUpColor: "#00c278",
      wickDownColor: "#ea383b",
    });

    // Deduplicate and sort ascending by Unix seconds (required by lightweight-charts)
    const bySec = new Map<number, { time: UTCTimestamp; open: number; high: number; low: number; close: number }>();
    for (const d of initialData) {
      const sec = Math.floor(d.timestamp / 1000);
      if (!Number.isFinite(sec) || Number.isNaN(d.open) || Number.isNaN(d.close)) continue;
      bySec.set(sec, {
        time: sec as UTCTimestamp,
        open: d.open,
        high: d.high,
        low: d.low,
        close: d.close,
      });
    }

    const sorted = Array.from(bySec.values()).sort((a, b) => Number(a.time) - Number(b.time));
    this.candleSeries.setData(sorted);

    if (sorted.length > 0) {
      const last = sorted[sorted.length - 1];
      this.lastBucketSec = Number(last.time);
      this.currentBar = {
        open: last.open,
        high: last.high,
        low: last.low,
        close: last.close,
      };
      this.chart.timeScale().fitContent();
    }
  }

  public updateFromTrade(price: number, timestampMs: number, intervalSeconds: number) {
    if (!Number.isFinite(price) || price <= 0) return;
    const rawSec = Math.floor(timestampMs / 1000);
    const bucketSec = Math.floor(rawSec / intervalSeconds) * intervalSeconds;
    const isFirstCandle = this.currentBar === null;

    if (!this.currentBar || bucketSec > this.lastBucketSec) {
      this.lastBucketSec = bucketSec;
      this.currentBar = {
        open: price,
        high: price,
        low: price,
        close: price,
      };
    } else {
      this.currentBar = {
        open: this.currentBar.open,
        high: Math.max(this.currentBar.high, price),
        low: Math.min(this.currentBar.low, price),
        close: price,
      };
    }

    this.candleSeries.update({
      time: this.lastBucketSec as UTCTimestamp,
      ...this.currentBar,
    });

    if (isFirstCandle) {
      this.chart.timeScale().fitContent();
    }
  }

  public destroy() {
    this.chart.remove();
  }
}
