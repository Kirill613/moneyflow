import { DateTime } from "luxon";
import { PointerEvent, useRef, useState } from "react";

export interface ChartPoint {
  time: number;
  value: number;
}

const H = 140;
const PAD_Y = 10;

const fmt = (value: number) =>
  value >= 1000
    ? value.toFixed(0)
    : value >= 100
    ? value.toFixed(2)
    : value >= 1
    ? value.toFixed(4).replace(/\.?0+$/, "")
    : value.toPrecision(4);

interface LineChartProps {
  points: ChartPoint[];
  unit: string;
}

// Full trend chart: 2px line on a recessive min/max grid, with a crosshair
// and tooltip following the finger/pointer.
export const LineChart = ({ points, unit }: LineChartProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const W = 300;
  const x = (index: number) => (index / Math.max(points.length - 1, 1)) * W;
  const y = (value: number) =>
    PAD_Y + (1 - (value - min) / span) * (H - PAD_Y * 2);
  const d = points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(
          point.value,
        ).toFixed(1)}`,
    )
    .join("");

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const ratio = Math.min(
      Math.max((event.clientX - rect.left) / rect.width, 0),
      1,
    );
    setHover(Math.round(ratio * (points.length - 1)));
  };

  const active = hover !== null ? points[hover] : null;
  const activeLeft = hover !== null ? (x(hover) / W) * 100 : 0;

  return (
    <div className="flex flex-col gap-1">
      <div className="text-[11px] text-subtext0">
        диапазон {fmt(min)} – {fmt(max)} {unit}
      </div>
      <div
        ref={ref}
        className="relative touch-none"
        style={{ height: H }}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`График: от ${fmt(values[0])} до ${fmt(
          values[values.length - 1],
        )} ${unit}`}
      >
        <svg
          className="absolute inset-0 w-full h-full overflow-visible"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
        >
          {[y(max), y((max + min) / 2), y(min)].map((lineY) => (
            <line
              key={lineY}
              x1={0}
              x2={W}
              y1={lineY}
              y2={lineY}
              stroke="rgb(var(--color-surface1))"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path
            d={d}
            fill="none"
            stroke="rgb(var(--color-lavender))"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {hover !== null && (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={0}
              y2={H}
              stroke="rgb(var(--color-overlay0))"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {active && (
          <>
            <div
              className="absolute w-2.5 h-2.5 rounded-full bg-lavender ring-2 ring-surface0 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{ left: `${activeLeft}%`, top: y(active.value) }}
            />
            <div
              data-testid="rate-tooltip"
              className="absolute top-0 px-2 py-1 rounded bg-surface1 text-[11px] text-text whitespace-nowrap pointer-events-none"
              style={{
                left: `${activeLeft}%`,
                transform: `translateX(${activeLeft > 60 ? "-100%" : "0"})`,
              }}
            >
              {DateTime.fromMillis(active.time).toFormat("dd.MM.yy")} ·{" "}
              <b>
                {fmt(active.value)} {unit}
              </b>
            </div>
          </>
        )}
      </div>
      <div className="flex justify-between text-[11px] text-subtext0">
        <span>{DateTime.fromMillis(points[0].time).toFormat("dd.MM.yy")}</span>
        <span>
          {DateTime.fromMillis(points[points.length - 1].time).toFormat(
            "dd.MM.yy",
          )}
        </span>
      </div>
    </div>
  );
};
