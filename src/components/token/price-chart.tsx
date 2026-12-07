"use client";

import {
  AreaSeries,
  ColorType,
  createChart,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  LineType,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { CHART_RANGES, chartTickLabel, type Candle, type ChartRange } from "@/lib/chart-ranges";
import { formatPrice } from "@/lib/format";

const COLORS = {
  text: "#7d8391",
  grid: "#ffffff08",
  accent: "#a97cff",
  volume: "#a97cff1a",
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
  const priceRef = useRef<ISeriesApi<"Area"> | null>(null);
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
        fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
        fontSize: 11,
        attributionLogo: true, // required by the Lightweight Charts license
      },
      grid: { vertLines: { visible: false }, horzLines: { color: COLORS.grid } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.22 } },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        // Explicit labels ("7 Dec", "15:00") and evenly spaced marks, so day marks never crowd the times.
        tickMarkFormatter: (time: unknown, type: number) => (typeof time === "number" ? chartTickLabel(time, type) : null),
        uniformDistribution: true,
      },
      crosshair: {
        vertLine: { color: "#ffffff26", labelBackgroundColor: "#1b1b21" },
        horzLine: { color: "#ffffff26", labelBackgroundColor: "#1b1b21" },
      },
      localization: { priceFormatter: (p: number) => formatPrice(p) },
    });
    priceRef.current = chart.addSeries(AreaSeries, {
      lineColor: COLORS.accent,
      lineWidth: 2,
      lineType: LineType.Curved,
      topColor: "#a97cff42",
      bottomColor: "#a97cff00",
      crosshairMarkerBorderColor: "#08080a",
      crosshairMarkerBackgroundColor: COLORS.accent,
      priceLineColor: "#a97cff66",
      priceFormat: { type: "custom", minMove: 1e-12, formatter: (p: number) => formatPrice(p) },
    });
    volumeRef.current = chart.addSeries(HistogramSeries, {
      priceScaleId: "",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volumeRef.current.priceScale().applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
    chartRef.current = chart;
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  // Push data whenever the candles change.
  useEffect(() => {
    if (!priceRef.current || !volumeRef.current) return;
    priceRef.current.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })));
    volumeRef.current.setData(
      candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: COLORS.volume })),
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
    <section className="card p-3.75 sm:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-medium tracking-tight">Price chart</h2>
          <p className="mt-0.5 truncate text-xs text-subtle">{poolLabel}</p>
        </div>
        <div role="group" aria-label="Chart range" className="seg">
          {(Object.keys(CHART_RANGES) as ChartRange[]).map((r) => (
            <button key={r} type="button" onClick={() => selectRange(r)} aria-pressed={r === range}>
              {CHART_RANGES[r].label}
            </button>
          ))}
        </div>
      </header>
      <div className="relative -mx-1 h-72 sm:h-80">
        <div ref={containerRef} className="absolute inset-0" />
        {(status.kind !== "idle" || empty) && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-surface-2/80 text-sm text-muted backdrop-blur-[2px]">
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
