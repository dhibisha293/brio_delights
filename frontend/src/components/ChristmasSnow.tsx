import { useMemo } from "react";

const FLAKES = Array.from({ length: 48 }, (_, i) => ({
  id: i,
  left: `${(i * 2.1 + (i % 5) * 1.7) % 100}%`,
  size: 14 + (i % 5) * 3.5,
  duration: `${8 + (i % 6) * 1.8}s`,
  delay: `${-(i * 0.45)}s`,
  opacity: 0.65 + (i % 4) * 0.1,
}));

/** Snow only during the festive season: 1 December – 6 January. */
function isFestiveSeason(d = new Date()): boolean {
  const m = d.getMonth();
  return m === 11 || (m === 0 && d.getDate() <= 6);
}

export default function ChristmasSnow() {
  const flakes = useMemo(() => FLAKES, []);
  if (!isFestiveSeason()) return null;

  return (
    <div className="christmas-snow" aria-hidden="true">
      {flakes.map((f) => (
        <span
          key={f.id}
          className="snowflake-3d"
          style={{
            left: f.left,
            fontSize: `${f.size}px`,
            animationDuration: f.duration,
            animationDelay: f.delay,
            opacity: f.opacity,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}
