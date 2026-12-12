import { useEffect, useState } from "react";
import type { ProfitPeriod, ChannelFilter } from "../../pages/Dashboard";

interface StatsStripProps {
  totalOrders: number;
  pendingCount: number;
  completedCount: number;
  totalSales: number;
  expenses: number;
  profit: number;
  profitPeriod: ProfitPeriod;
  onProfitPeriodChange: (period: ProfitPeriod) => void;
  channelFilter: ChannelFilter;
  onChannelFilterChange: (channel: ChannelFilter) => void;
}

function useCountUp(target: number, prefix: string = ""): string {
  const [display, setDisplay] = useState(() => `${prefix}0`);

  useEffect(() => {
    const reduce =
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce) {
      setDisplay(`${prefix}${Math.round(target).toLocaleString("en-IN")}`);
      return;
    }

    let startTime: number | null = null;
    const duration = 1300;
    let animId: number;

    const step = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min(1, (timestamp - startTime) / duration);
      // ease-out cubic
      const ease = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(target * ease);
      setDisplay(`${prefix}${current.toLocaleString("en-IN")}`);

      if (progress < 1) {
        animId = requestAnimationFrame(step);
      }
    };

    const timer = setTimeout(() => {
      animId = requestAnimationFrame(step);
    }, 350);

    return () => {
      clearTimeout(timer);
      if (animId) cancelAnimationFrame(animId);
    };
  }, [target, prefix]);

  return display;
}

export default function StatsStrip({
  totalOrders,
  pendingCount,
  completedCount,
  totalSales,
  expenses,
  profit,
  profitPeriod,
  onProfitPeriodChange,
  channelFilter,
  onChannelFilterChange,
}: StatsStripProps) {
  const totalOrdersStr = useCountUp(totalOrders, "");
  const totalSalesStr = useCountUp(totalSales, "₹");
  const expensesStr = useCountUp(expenses, "₹");
  const profitStr = useCountUp(profit, "₹");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px", marginTop: "20px" }}>
        <div
          role="group"
          aria-label="Order channel filter"
          style={{
            display: "inline-flex",
            gap: "2px",
            padding: "3px",
            borderRadius: "999px",
            background: "var(--line)",
          }}
        >
          {(
            [
              { id: "all", label: "All" },
              { id: "direct", label: "Our Own" },
              { id: "shop", label: "Shop" },
              { id: "offers", label: "Offers" },
              { id: "donated", label: "Donated" },
            ] as const
          ).map((opt) => {
            const active = channelFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChannelFilterChange(opt.id)}
                aria-pressed={active}
                style={{
                  border: 0,
                  borderRadius: "999px",
                  padding: "4px 12px",
                  fontSize: "12px",
                  fontWeight: active ? 700 : 500,
                  cursor: "pointer",
                  background: active ? "var(--hero)" : "transparent",
                  color: active ? "#fff" : "var(--ink)",
                  transition: "background-color 0.15s ease, color 0.15s ease",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <div
          role="group"
          aria-label="Dashboard period filter"
          style={{
            display: "inline-flex",
            gap: "2px",
            padding: "3px",
            borderRadius: "999px",
            background: "var(--line)",
          }}
        >
          {(
            [
              { id: "today", label: "Today" },
              { id: "month", label: "This Month" },
              { id: "overall", label: "Overall" },
            ] as const
          ).map((opt) => {
            const active = profitPeriod === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onProfitPeriodChange(opt.id)}
                aria-pressed={active}
                style={{
                  border: 0,
                  borderRadius: "999px",
                  padding: "4px 12px",
                  fontSize: "12px",
                  fontWeight: active ? 700 : 500,
                  cursor: "pointer",
                  background: active ? "var(--rose)" : "transparent",
                  color: active ? "#fff" : "var(--ink)",
                  transition: "background-color 0.15s ease, color 0.15s ease",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="strip" role="list">
      <div className="stat" role="listitem">
        <div className="stat-label">
          <span className="dot" style={{ "--c": "var(--rose)" } as React.CSSProperties}></span>
          Total orders
        </div>
        <div className="stat-value" data-count={totalOrders}>
          {totalOrdersStr}
        </div>
        <div className="stat-note">{pendingCount} pending</div>
      </div>

      <div className="stat" role="listitem">
        <div className="stat-label">
          <span className="dot" style={{ "--c": "var(--mint)" } as React.CSSProperties}></span>
          Total sales
        </div>
        <div className="stat-value" data-count={totalSales} data-prefix="₹">
          {totalSalesStr}
        </div>
        <div className="stat-note">{completedCount} completed</div>
      </div>

      <div className="stat" role="listitem">
        <div className="stat-label">
          <span className="dot" style={{ "--c": "var(--hero)" } as React.CSSProperties}></span>
          Expenses
        </div>
        <div className="stat-value" data-count={expenses} data-prefix="₹">
          {expensesStr}
        </div>
        <div className="stat-note">
          {profitPeriod === "today"
            ? "Today, estimated"
            : profitPeriod === "month"
              ? "This month, estimated"
              : "Overall, estimated"}
        </div>
      </div>

      <div className="stat profit" role="listitem">
        <div className="stat-label">
          <span className="dot" style={{ "--c": "var(--peach)" } as React.CSSProperties}></span>
          Profit
        </div>
        <div className="stat-value" data-count={profit} data-prefix="₹">
          {profitStr}
        </div>
        <div className="stat-note">
          {profitPeriod === "today"
            ? "Today, estimated"
            : profitPeriod === "month"
              ? "This month, estimated"
              : "Overall, estimated"}
        </div>
      </div>
    </div>
    </div>
  );
}
