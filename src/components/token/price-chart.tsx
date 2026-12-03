"use client";

import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { CHART_RANGES, type Candle, type ChartRange } from "@/lib/chart-ranges";
import { formatPrice } from "@/lib/format";

const COLORS = {
  text: "#8b95a5",
  grid: "#151a22",
  border: "#1f2630",
  up: "#2fd17a",
  down: "#f2545b",
};

interface Props {
  network: string;
  pool: string;
  token: string;
  poolLabel: string;
  initialRange: ChartRange;
  initialCandles: Candle[];
}

type Status = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string };

export function PriceChart({ network, pool, token, poolLabel, initialRange, initialCandles }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const cacheRef = useRef(new Map<ChartRange, Candle[]>([[initialRange, initialCandles]]));

  const [range, setRange] = useState<ChartRange>(initialRange);
  const [candles, setCandles] = useState<Candle[]>(initialCandles);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  // Create the chart once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: COLORS.text,
        fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui",
        attributionLogo: true, // required by the Lightweight Charts license
      },
      grid: { vertLines: { color: COLORS.grid }, horzLines: { color: COLORS.grid } },
      rightPriceScale: { borderColor: COLORS.border },
      timeScale: { borderColor: COLORS.border, timeVisible: true, secondsVisible: false },
      localization: { priceFormatter: (p: number) => formatPrice(p) },
    });
    candleRef.current = chart.addSeries(CandlestickSeries, {
      upColor: COLORS.up,
      downColor: COLORS.down,
      borderVisible: false,
      wickUpColor: COLORS.up,
      wickDownColor: COLORS.down,
      priceFormat: { type: "custom", minMove: 1e-12, formatter: (p: number) => formatPrice(p) },
    });
    volumeRef.current = chart.addSeries(HistogramSeries, {
      priceScaleId: "",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volumeRef.current.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    chartRef.current = chart;
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  // Push data whenever the candles change.
  useEffect(() => {
    if (!candleRef.current || !volumeRef.current) return;
    candleRef.current.setData(
      candles.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })),
    );
    volumeRef.current.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? `${COLORS.up}55` : `${COLORS.down}55`,
      })),
    );
    chartRef.current?.timeScale().fitContent();
  }, [candles]);

  async function selectRange(next: ChartRange) {
    if (next === range && status.kind !== "error") return;
    setRange(next);
    const cached = cacheRef.current.get(next);
    if (cached) {
      setCandles(cached);
      setStatus({ kind: "idle" });
      return;
    }
    setStatus({ kind: "loading" });
    try {
      const qs = new URLSearchParams({ range: next, token });
      const res = await fetch(`/api/networks/${network}/pools/${pool}/ohlcv?${qs}`);
      if (!res.ok) {
        throw new Error(
          res.status === 429 ? "Rate limited by the data provider. Try again shortly." : "Couldn't load chart data.",
        );
      }
      const body = (await res.json()) as { candles: Candle[] };
      cacheRef.current.set(next, body.candles);
      setCandles(body.candles);
      setStatus({ kind: "idle" });
    } catch (err) {
      setStatus({ kind: "error", message: err instanceof Error ? err.message : "Couldn't load chart data." });
    }
  }

  const empty = candles.length === 0;

  return (
    <section className="rounded-lg border border-border bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="text-sm font-medium">
          Price <span className="font-normal text-subtle">· {poolLabel}</span>
        </h2>
        <div role="group" aria-label="Chart range" className="flex gap-1">
          {(Object.keys(CHART_RANGES) as ChartRange[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => selectRange(r)}
              aria-pressed={r === range}
              className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                r === range ? "bg-surface-2 text-foreground" : "text-muted hover:bg-surface-2 hover:text-foreground"
              }`}
            >
              {CHART_RANGES[r].label}
            </button>
          ))}
        </div>
      </header>
      <div className="relative h-72 sm:h-80">
        <div ref={containerRef} className="absolute inset-0" />
        {(status.kind !== "idle" || empty) && (
          <div className="absolute inset-0 grid place-items-center bg-surface/70 text-sm text-muted">
            {status.kind === "loading"
              ? "Loading…"
              : status.kind === "error"
                ? <span role="alert">{status.message}</span>
                : "No trades in this range."}
          </div>
        )}
      </div>
    </section>
  );
}
