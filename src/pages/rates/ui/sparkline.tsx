import { RatePoint } from "@shared/api/rate-history-api";

const W = 72;
const H = 28;

export const Sparkline = ({ points }: { points: RatePoint[] | null }) => {
  if (!points || points.length < 2) {
    return <div style={{ width: W, height: H }} aria-hidden />;
  }
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const d = points
    .map((point, index) => {
      const x = (index / (points.length - 1)) * (W - 2) + 1;
      const y = H - 2 - ((point.value - min) / span) * (H - 4);
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join("");
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <path
        d={d}
        fill="none"
        stroke="rgb(var(--color-lavender))"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
};
