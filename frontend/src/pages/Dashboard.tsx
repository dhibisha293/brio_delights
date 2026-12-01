import { useState, useEffect } from "react";
import { Order, listOrders, listPantry, PantryItem } from "../api";
import {
  AwningHero,
  StatsStrip,
  BestSellers,
  OrdersRing,
  CakeChart,
} from "../components/dashboard";

export type ProfitPeriod = "today" | "month" | "overall";

function getLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function Dashboard() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [profitPeriod, setProfitPeriod] = useState<ProfitPeriod>("month");
  useEffect(() => {
    Promise.all([
      listOrders().catch((err) => {
        console.error("Failed to load orders", err);
        return [] as Order[];
      }),
      listPantry().catch((err) => {
        console.error("Failed to load pantry", err);
        return [] as PantryItem[];
      }),
    ]).then(([ordersData, pantryData]) => {
      setOrders(ordersData);
      setPantryItems(pantryData);
    });
  }, []);

  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const monthKey = todayKey.slice(0, 7);

  const matchesPeriod = (dateStr: string | null | undefined) => {
    if (profitPeriod === "overall") return true;
    if (!dateStr) return false;
    const key = dateStr.slice(0, 10);
    return profitPeriod === "today" ? key === todayKey : key.startsWith(monthKey);
  };

  const filteredOrders = orders.filter((order) =>
    matchesPeriod(order.order_date || order.created_at)
  );

  const totalSales = filteredOrders.reduce((acc, order) => {
    if (order.status === "Pending" && order.payment_status === "Not Paid") return acc;
    return acc + order.price;
  }, 0);

  const pendingCount = filteredOrders.filter((o) => o.status === "Pending").length;
  const completedCount = filteredOrders.filter((o) => o.status === "Completed").length;
  const totalOrders = filteredOrders.length;

  const pantryExpenses = pantryItems.reduce((acc, item) => acc + (item.cost || 0), 0);
  const baseExpenses = pantryExpenses > 0 ? pantryExpenses : 430;
  const expenses = profitPeriod === "today" ? 0 : baseExpenses;
  const profit = Math.max(0, totalSales - expenses);

  return (
    <div className="board">
      <div className="col">
        <section>
          <AwningHero
            totalOrders={totalOrders}
            pendingCount={pendingCount}
          />
          <StatsStrip
            totalOrders={totalOrders}
            pendingCount={pendingCount}
            completedCount={completedCount}
            totalSales={totalSales}
            expenses={expenses}
            profit={profit}
            profitPeriod={profitPeriod}
            onProfitPeriodChange={setProfitPeriod}
          />
        </section>

        <div className="lower">
          <BestSellers orders={filteredOrders} />
          <OrdersRing
            totalOrders={totalOrders}
            completedCount={completedCount}
            pendingCount={pendingCount}
          />
        </div>
      </div>

      <CakeChart orders={filteredOrders} />
    </div>
  );
}
