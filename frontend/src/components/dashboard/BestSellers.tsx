import { useMemo } from "react";
import { Order, countsAsSale } from "../../api";
import type { ProfitPeriod } from "../../pages/Dashboard";

interface BestSellersProps {
  orders: Order[];
  period: ProfitPeriod;
}

function getProductEmoji(name: string, type?: string): string {
  const text = `${name} ${type || ""}`.toLowerCase();
  if (text.includes("brownie") || text.includes("choco") || text.includes("truffle")) return "🍫";
  if (text.includes("cupcake") || text.includes("muffin")) return "🧁";
  if (text.includes("cookie") || text.includes("biscuit")) return "🍪";
  if (text.includes("pastry") || text.includes("croissant")) return "🥐";
  if (text.includes("bread") || text.includes("loaf") || text.includes("bun")) return "🍞";
  if (text.includes("cake")) return "🎂";
  return "🧁";
}

const BAR_COLORS = ["var(--hero)", "var(--rose)", "var(--petal)"];

export default function BestSellers({ orders, period }: BestSellersProps) {
  const monthName = new Date().toLocaleString("en-IN", { month: "long" });
  const title =
    period === "today" ? "Best sellers today" : period === "month" ? "Best sellers this month" : "Best sellers overall";
  const hint =
    period === "today" ? "Ranked by sales today" : period === "month" ? `Ranked by sales in ${monthName}` : "Ranked by all-time sales";
  const empty =
    period === "today" ? "No sales yet today." : period === "month" ? "No sales yet this month." : "No sales yet.";

  // The dashboard passes orders already filtered to the chosen period and channel.
  const topProducts = useMemo(() => {
    const grouped = orders.reduce((acc, order) => {
      if (!countsAsSale(order)) return acc;
      const name = order.product_name || "Unknown Product";
      if (!acc[name]) {
        acc[name] = { name, sales: 0, type: order.product_type };
      }
      acc[name].sales += order.price;
      return acc;
    }, {} as Record<string, { name: string; sales: number; type: string }>);

    const sorted = Object.values(grouped).sort((a, b) => b.sales - a.sales);
    return sorted.slice(0, 3);
  }, [orders]);

  const topSellerAmount = topProducts[0]?.sales || 1;

  return (
    <section className="card">
      <h3>{title}</h3>
      <p className="hint">{hint}</p>

      {topProducts.length === 0 ? (
        <p className="hint" style={{ marginBottom: 0, fontStyle: "italic" }}>
          {empty}
        </p>
      ) : (
        <ul className="sellers">
          {topProducts.map((p, idx) => {
            const widthPct = Math.round((p.sales / topSellerAmount) * 100);
            const color = BAR_COLORS[idx] || "var(--petal)";
            const emoji = getProductEmoji(p.name, p.type);

            return (
              <li key={p.name} className="seller">
                <div className="seller-badge" aria-hidden="true">
                  {emoji}
                </div>
                <div>
                  <div className="seller-name">{p.name}</div>
                  <div className="bar">
                    <i
                      style={
                        {
                          "--w": `${widthPct}%`,
                          "--c": color,
                        } as React.CSSProperties
                      }
                    />
                  </div>
                </div>
                <div className="seller-amt">
                  ₹{Math.round(p.sales).toLocaleString("en-IN")}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
