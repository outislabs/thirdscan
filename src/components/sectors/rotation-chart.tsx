"use client";

import { useEffect, useRef, useState } from "react";
import type { SectorId } from "@/lib/sectors/sectors";

export interface RotationPoint {
  day: string;
  estimated: boolean;
  /** True for the point built from the current (live) overview. */
  now: boolean;
  shares: Record<SectorId, number>;
}

export interface ChartSector {
  id: SectorId;
  name: string;
  color: string;
}

const HEIGHT = 260;
const M = { top: 22, right: 8, bottom: 24, left: 36 };

const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const formatDay = (day: string) => dayFmt.format(Date.parse(`${day}T00:00:00Z`));
const pct = (n: number) => `${n.toFixed(1)}%`;

/**
 * Smooth path through points: quadratic curves via midpoints. Every edge of
 * the stack uses the same parameterisation, so stacked edges never cross.
 */
function smooth(pts: (readonly [number, number])[]): string {
  if (pts.length < 3) return pts.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join("");
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += `Q${cx},${cy} ${(cx + nx) / 2},${(cy + ny) / 2}`;
  }
  const last = pts[pts.length - 1];
  return `${d}L${last[0]},${last[1]}`;
}

/** Width of the element, tracked with ResizeObserver. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Stacked 100% area of each sector's share of tracked volume, by day. */
export function RotationChart({ points, sectors }: { points: RotationPoint[]; sectors: ChartSector[] }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const latest = points.at(-1);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Legend">
          {sectors.map((s) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: s.color }} />
              <span className="text-foreground">{s.name}</span>
              {latest && <span className="num">{pct(latest.shares[s.id])}</span>}
            </li>
          ))}
        </ul>
        <div role="group" aria-label="View" className="seg">
          {(["chart", "table"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="capitalize">
              {v}
            </button>
          ))}
        </div>
      </div>
      {view === "chart" ? <Chart points={points} sectors={sectors} /> : <ShareTable points={points} sectors={sectors} />}
    </div>
  );
}

function Chart({ points, sectors }: { points: RotationPoint[]; sectors: ChartSector[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = points.length;
  const innerW = Math.max(width - M.left - M.right, 1);
  const innerH = HEIGHT - M.top - M.bottom;
  const x = (i: number) => M.left + (n > 1 ? (i / (n - 1)) * innerW : innerW / 2);
  const y = (share: number) => M.top + innerH * (1 - share / 100);

  // Cumulative share below each sector, per point (first sector at the bottom).
  const stacks = points.map((p) => {
    let acc = 0;
    return sectors.map((s) => {
      const lo = acc;
      acc += p.shares[s.id];
      return [lo, acc] as const;
    });
  });

  const lastEstimated = points.findLastIndex((p) => p.estimated);
  const step = n > 1 ? innerW / (n - 1) : innerW;
  const tickEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 80))));

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - rect.left - M.left) / innerW) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  }

  const hp = hover !== null ? points[hover] : null;
  const tooltipLeft = hover !== null ? Math.min(Math.max(x(hover) - 90, 0), Math.max(width - 180, 0)) : 0;

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`Share of tracked volume by sector, ${n} days. Switch to Table for the values.`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          className="block touch-pan-y select-none"
        >
          <defs>
            <pattern id="est-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-surface)" strokeWidth="2" strokeOpacity="0.55" />
            </pattern>
          </defs>

          {sectors.map((s, k) => {
            if (n === 1) {
              const [lo, hi] = stacks[0][k];
              return (
                <rect
                  key={s.id}
                  x={M.left}
                  width={innerW}
                  y={y(hi)}
                  height={Math.max(y(lo) - y(hi), 0)}
                  fill={s.color}
                  stroke="var(--color-surface)"
                  strokeWidth="1.2"
                />
              );
            }
            const top = smooth(points.map((_, i) => [x(i), y(stacks[i][k][1])] as const));
            const bottom = smooth(points.map((_, i) => [x(i), y(stacks[i][k][0])] as const).reverse());
            return <path key={s.id} d={`${top}L${bottom.slice(1)}Z`} fill={s.color} fillOpacity="0.92" />;
          })}
          {/* 1.5px surface gap between neighbouring bands. */}
          {n > 1 &&
            sectors.slice(0, -1).map((s, k) => (
              <path
                key={s.id}
                d={smooth(points.map((_, i) => [x(i), y(stacks[i][k][1])] as const))}
                fill="none"
                stroke="var(--color-surface)"
                strokeWidth="1.2"
              />
            ))}

          {lastEstimated >= 0 && n > 1 && (
            <g>
              <rect
                x={M.left}
                y={M.top}
                width={Math.min(x(lastEstimated) + step / 2, M.left + innerW) - M.left}
                height={innerH}
                fill="url(#est-hatch)"
              />
              {lastEstimated < n - 1 && (
                <line
                  x1={x(lastEstimated) + step / 2}
                  x2={x(lastEstimated) + step / 2}
                  y1={M.top - 14}
                  y2={M.top + innerH}
                  stroke="var(--color-foreground)"
                  strokeDasharray="3 3"
                  strokeOpacity="0.6"
                />
              )}
              {/* Bracket spanning the estimated days, with end ticks. */}
              {(() => {
                const end = Math.min(x(lastEstimated) + step / 2, M.left + innerW);
                return (
                  <g stroke="var(--color-muted)" strokeOpacity="0.55" strokeWidth="1">
                    <line x1={M.left} x2={end} y1={M.top - 4} y2={M.top - 4} />
                    <line x1={M.left} x2={M.left} y1={M.top - 8} y2={M.top - 1} />
                    <line x1={end} x2={end} y1={M.top - 8} y2={M.top - 1} />
                  </g>
                );
              })()}
              <text x={M.left + 5} y={M.top - 9} className="fill-muted text-[11px]">
                Estimated
              </text>
              {lastEstimated < n - 1 && (
                <text x={M.left + innerW} y={M.top - 8} textAnchor="end" className="fill-muted text-[11px]">
                  Live
                </text>
              )}
            </g>
          )}

          {[0, 25, 50, 75, 100].map((t) => (
            <g key={t}>
              {t % 100 !== 0 && (
                <line x1={M.left} x2={M.left + innerW} y1={y(t)} y2={y(t)} stroke="var(--color-surface)" strokeOpacity="0.35" />
              )}
              <text x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-subtle text-[10px] tabular-nums">
                {t}%
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % tickEvery === 0 || i === n - 1 ? (
              <text
                key={p.day}
                x={x(i)}
                y={HEIGHT - 6}
                textAnchor={i === 0 && n > 1 ? "start" : i === n - 1 ? "end" : "middle"}
                className="fill-subtle text-[10px]"
              >
                {p.now ? "Now" : formatDay(p.day)}
              </text>
            ) : null,
          )}

          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + innerH} stroke="var(--color-foreground)" strokeWidth="1" />
          )}
          {/* Full-height hit area. */}
          <rect x={M.left} y={M.top} width={innerW} height={innerH} fill="transparent" />
        </svg>
      )}
      {!width && <div style={{ height: HEIGHT }} />}

      {hp && (
        <div
          role="status"
          className="pointer-events-none absolute top-6 z-10 w-[190px] rounded-xl border border-border-strong bg-surface-2/95 p-3 text-xs shadow-2xl shadow-black/50 backdrop-blur"
          style={{ left: tooltipLeft }}
        >
          <p className="mb-1 font-medium">
            {hp.now ? "Now (last 24h)" : formatDay(hp.day)}
            {hp.estimated && <span className="ml-1 font-normal text-muted">· estimated</span>}
          </p>
          <ul className="space-y-0.5">
            {[...sectors].reverse().map((s) => (
              <li key={s.id} className="flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-full" style={{ background: s.color }} />
                <span className="flex-1 text-muted">{s.name}</span>
                <span className="num">{pct(hp.shares[s.id])}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ShareTable({ points, sectors }: { points: RotationPoint[]; sectors: ChartSector[] }) {
  return (
    <div className="relative max-h-[260px] overflow-auto rounded-xl border border-border">
      <table className="num w-full text-xs">
        <caption className="sr-only">Share of tracked volume by sector and day</caption>
        <thead className="sticky top-0 bg-surface-2 text-muted">
          <tr>
            <th scope="col" className="px-2 py-1.5 text-left font-medium">Day</th>
            {sectors.map((s) => (
              <th key={s.id} scope="col" className="px-2 py-1.5 text-right font-medium whitespace-nowrap">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...points].reverse().map((p) => (
            <tr key={p.day + p.now} className="border-t border-border">
              <th scope="row" className="px-2 py-1 text-left font-normal whitespace-nowrap">
                {p.now ? "Now" : formatDay(p.day)}
                {p.estimated && <span className="ml-1 text-muted">est.</span>}
              </th>
              {sectors.map((s) => (
                <td key={s.id} className="px-2 py-1 text-right">
                  {pct(p.shares[s.id])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
