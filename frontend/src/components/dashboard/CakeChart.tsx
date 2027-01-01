import { useState, useMemo } from "react";
import { Order, countsAsSale } from "../../api";

interface CakeChartProps {
  orders: Order[];
}

interface MonthData {
  key: string;
  label: string;
  shortLabel: string;
  sales: number;
  isCurrentMonth: boolean;
}

const DRIPS = [10, 22, 14, 26, 12, 20, 16, 28, 12, 22, 15, 24, 11, 20];
const SPR_COLS = ["#FFF7EC", "#FFB3C7", "#3DB88C", "#FFB482"];
const MAX_TIERS = 6;

export default function CakeChart({ orders }: CakeChartProps) {
  const [activeNote, setActiveNote] = useState<string | null>(null);

  const defaultNote =
    "Each tier is one month (up to the last 6). Tap or hover a tier to see its share of your sales.";

  const { months, totalSales, maxSales } = useMemo(() => {
    const monthLabel = (key: string, opts: Intl.DateTimeFormatOptions) => {
      const [y, m] = key.split("-").map(Number);
      return new Date(y, m - 1, 1).toLocaleString("en-IN", opts);
    };

    // Sales per calendar month (keyed from the date string, so time zones can't shift it).
    const salesByKey = new Map<string, number>();
    for (const order of orders) {
      if (!countsAsSale(order)) continue;
      const key = (order.order_date || "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(key)) continue;
      salesByKey.set(key, (salesByKey.get(key) ?? 0) + order.price);
    }

    // The last MAX_TIERS calendar months up to this one, starting no earlier than the first sale.
    const now = new Date();
    const keys: string[] = [];
    for (let i = MAX_TIERS - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    }
    const firstSale = [...salesByKey.keys()].sort()[0];
    const currentKey = keys[keys.length - 1];
    const shown = keys.filter((k) => k === currentKey || (firstSale !== undefined && k >= firstSale));

    const latest: MonthData[] = shown.map((key) => ({
      key,
      label: monthLabel(key, { month: "short", year: "numeric" }),
      shortLabel: monthLabel(key, { month: "short" }),
      sales: salesByKey.get(key) ?? 0,
      isCurrentMonth: key === currentKey,
    }));

    const total = latest.reduce((sum, m) => sum + m.sales, 0) || 1;
    const max = Math.max(...latest.map((m) => m.sales), 1);
    return { months: latest, totalSales: total, maxSales: max };
  }, [orders]);

  const W = 260;
  const cx = 150;

  // Stack tiers from the plate (y=290) up to y=70, leaving room for the cherry.
  // Lower tiers are a little taller; colours alternate so neighbours stay distinct.
  const tierConfigs = useMemo(() => {
    const count = months.length;
    const top = 70;
    const bottom = 290;
    const weights = Array.from({ length: count }, (_, i) => 1 + (count - 1 - i) * 0.18);
    const sum = weights.reduce((a, b) => a + b, 0);
    const palette = [
      { fill: "var(--hero)", textFill: "#FFFFFF" },
      { fill: "var(--hero-alt)", textFill: "#FFFFFF" },
      { fill: "var(--petal)", textFill: "#4A0D26" },
    ];
    let y = bottom;
    return weights.map((wgt, i) => {
      const hgt = Math.round(((bottom - top) * wgt) / sum);
      y -= hgt;
      const colour = palette[i % palette.length];
      return {
        cls: `t${i + 1}`,
        y,
        hgt,
        ...colour,
        amtSize: hgt >= 80 ? 22 : hgt >= 64 ? 17 : 13,
      };
    });
  }, [months.length]);

  const topTierY = tierConfigs[tierConfigs.length - 1]?.y ?? 110;
  const cherryY = topTierY - 12;

  const pct = (val: number) => Math.round((val / totalSales) * 100);

  // Seeded sprinkles inside tier body for visual delight
  const tierSprinkles = useMemo(() => {
    let seed = 19;
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    return Array.from({ length: 14 }).map((_, k) => {
      const side = k % 2 ? 1 : -1;
      const sx = cx + side * (60 + rnd() * (W / 2 - 70));
      const syOffset = 38 + rnd() * 32;
      const col = SPR_COLS[k % SPR_COLS.length];
      const rot = Math.round(rnd() * 180);
      return { sx, syOffset, col, rot };
    });
  }, []);

  return (
    <section className="card cake">
      <h3>Sales by month</h3>
      <p className="hint">Your sales, stacked like a cake</p>

      <div className="cake-art">
        <svg
          id="cake"
          viewBox="0 0 300 320"
          role="group"
          aria-label="Stacked sales cake chart"
        >
          {/* Plate */}
          <ellipse cx={cx} cy={296} rx={142} ry={14} fill="var(--plate)" />
          <rect
            x={cx - 14}
            y={300}
            width={28}
            height={8}
            rx={3}
            fill="var(--plate)"
          />

          {/* Tiers */}
          {months.map((m, idx) => {
            const cfg = tierConfigs[idx];
            if (!cfg) return null;
            const w = Math.max(70, Math.round(W * (m.sales / maxSales)));
            const x = cx - w / 2;
            const nDrips = Math.max(4, Math.round(w / 16));
            // Text layout: two lines (month, amount) on tall tiers, one line on short ones.
            const twoLine = cfg.hgt >= 64;
            const big = cfg.hgt >= 80;
            const labelY = cfg.y + cfg.hgt - (big ? 44 : 30);
            const amountY = cfg.y + cfg.hgt - (twoLine ? (big ? 16 : 11) : 9);
            const textTop = twoLine ? labelY - (big ? 14 : 12) * 0.8 : amountY - cfg.amtSize * 0.8;
            // Frosting must end just above the text so it never covers it.
            const ribbon = cfg.hgt < 50 ? 8 : 12;
            const dripRoom = Math.max(3, textTop - 3 - (cfg.y + ribbon / 2));
            const step = w / nDrips;
            const labelStr = `${m.label}, ${Math.round(m.sales).toLocaleString(
              "en-IN"
            )} rupees`;
            const noteStr = `${m.label}${
              m.isCurrentMonth ? " so far" : ""
            }: ₹${Math.round(m.sales).toLocaleString("en-IN")}, which is ${pct(
              m.sales
            )}% of all sales shown.`;

            return (
              <g
                key={m.key}
                className={`t ${cfg.cls}`}
                tabIndex={0}
                role="img"
                aria-label={labelStr}
                onMouseEnter={() => setActiveNote(noteStr)}
                onMouseLeave={() => setActiveNote(null)}
                onFocus={() => setActiveNote(noteStr)}
                onBlur={() => setActiveNote(null)}
                onClick={() => setActiveNote(noteStr)}
              >
                {/* Tier Body */}
                <rect
                  x={x}
                  y={cfg.y}
                  width={w}
                  height={cfg.hgt}
                  rx={14}
                  fill={cfg.fill}
                />

                {/* Frosting top ribbon */}
                <rect
                  x={x}
                  y={cfg.y}
                  width={w}
                  height={ribbon}
                  rx={ribbon / 2}
                  fill="var(--frost)"
                />

                {/* Frosting drips */}
                {Array.from({ length: nDrips }).map((_, i) => {
                  const len = Math.min(12 + DRIPS[i % DRIPS.length] * 0.8, dripRoom);
                  return (
                    <rect
                      key={i}
                      x={x + i * step + step * 0.2}
                      y={cfg.y + ribbon / 2}
                      width={step * 0.6}
                      height={len}
                      rx={step * 0.3}
                      fill="var(--frost)"
                    />
                  );
                })}

                {/* Sprinkles on taller tier */}
                {cfg.hgt >= 80 &&
                  tierSprinkles.map((sp, k) => (
                    <rect
                      key={k}
                      x={sp.sx}
                      y={cfg.y + sp.syOffset}
                      width={4}
                      height={11}
                      rx={2}
                      fill={sp.col}
                      transform={`rotate(${sp.rot} ${sp.sx} ${cfg.y + sp.syOffset})`}
                    />
                  ))}

                {twoLine ? (
                  <>
                    <text
                      x={cx}
                      y={labelY}
                      textAnchor="middle"
                      fontSize={big ? 14 : 12}
                      fill={cfg.textFill}
                      opacity={0.92}
                    >
                      {big ? m.label : m.shortLabel}
                    </text>
                    <text
                      x={cx}
                      y={amountY}
                      textAnchor="middle"
                      fontSize={cfg.amtSize}
                      fill={cfg.textFill}
                    >
                      ₹{Math.round(m.sales).toLocaleString("en-IN")}
                    </text>
                  </>
                ) : (
                  <text
                    x={cx}
                    y={amountY}
                    textAnchor="middle"
                    fontSize={cfg.amtSize}
                    fill={cfg.textFill}
                  >
                    {m.shortLabel} · ₹{Math.round(m.sales).toLocaleString("en-IN")}
                  </text>
                )}
              </g>
            );
          })}

          {/* Cherry on top of the uppermost tier */}
          <g className="cherry">
            <path
              d={`M150 ${cherryY + 2}c2-14 8-20 18-24`}
              fill="none"
              stroke="#4A0D26"
              strokeWidth={2.4}
              strokeLinecap="round"
            />
            <circle cx={150} cy={cherryY + 8} r={11} fill="#C0123F" />
            <circle cx={146} cy={cherryY + 4} r={3} fill="#fff" opacity={0.55} />
          </g>
        </svg>
      </div>

      {/* Legend */}
      <ul className="legend">
        {months.map((m, idx) => {
          const cfg = tierConfigs[idx];
          return (
            <li key={m.key}>
              <span
                className="sw"
                style={{ background: cfg ? cfg.fill : "var(--petal)" }}
              />
              {m.label} {m.isCurrentMonth && <em>so far</em>}
              <b>₹{Math.round(m.sales).toLocaleString("en-IN")}</b>
            </li>
          );
        })}
      </ul>

      <p className="cake-note" id="readout" aria-live="polite">
        {activeNote || defaultNote}
      </p>
    </section>
  );
}
