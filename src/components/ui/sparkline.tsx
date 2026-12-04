"use client";

import { Suspense, use, useId } from "react";

/** Smooth line through `points` (oldest first) with a soft gradient fill. Green if up over the span, red if down. */
export function Sparkline({ points, width = 96, height = 32 }: { points: number[]; width?: number; height?: number }) {
  const id = useId();
  const min = Math.min(...points);
  const max = Math.max(...points);
  const pad = 2;
  const x = (i: number) => (i / (points.length - 1)) * width;
  const y = (v: number) => (max === min ? height / 2 : pad + (1 - (v - min) / (max - min)) * (height - pad * 2));
  const xy = points.map((v, i) => [x(i), y(v)] as const);

  // Quadratic curves through midpoints: smooth, and never overshoots the data.
  let d = `M${xy[0][0]},${xy[0][1]}`;
  for (let i = 1; i < xy.length - 1; i++) {
    const [cx, cy] = xy[i];
    const [nx, ny] = xy[i + 1];
    d += ` Q${cx},${cy} ${(cx + nx) / 2},${(cy + ny) / 2}`;
  }
  const last = xy[xy.length - 1];
  d += ` L${last[0]},${last[1]}`;

  const up = points[points.length - 1] >= points[0];
  const color = up ? "var(--color-up)" : "var(--color-down)";
  const change = ((points[points.length - 1] - points[0]) / points[0]) * 100;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`24h trend ${up ? "up" : "down"} ${Math.abs(change).toFixed(1)}%`}
      className="block overflow-visible"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${width},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FromPromise({
  data,
  k,
  width,
  height,
}: {
  data: Promise<Record<string, number[]>>;
  k: string;
  width: number;
  height: number;
}) {
  const points = use(data)[k];
  // A missing sparkline shows nothing, never an error.
  if (!points) return <span aria-hidden className="block" style={{ width, height }} />;
  return <Sparkline points={points} width={width} height={height} />;
}

/** Table cell sparkline that streams in after the row: shows a faint placeholder until its data resolves. */
export function StreamedSparkline({
  data,
  k,
  width = 96,
  height = 32,
}: {
  data: Promise<Record<string, number[]>>;
  k: string;
  width?: number;
  height?: number;
}) {
  return (
    <Suspense fallback={<span aria-hidden className="skeleton block opacity-50" style={{ width, height: height * 0.6 }} />}>
      <FromPromise data={data} k={k} width={width} height={height} />
    </Suspense>
  );
}
