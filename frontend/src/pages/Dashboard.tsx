import { useState, useEffect } from "react";
import { Order, Offer, listOrders, listPantry, PantryItem, listExpenses, Expense, listOffers } from "../api";
import { lookupMenuCost } from "../menuPrices";
import {
  AwningHero,
  StatsStrip,
  BestSellers,
  OrdersRing,
  CakeChart,
} from "../components/dashboard";

export type ProfitPeriod = "today" | "month" | "overall";
export type ChannelFilter = "all" | "direct" | "shop" | "offers";

function getLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function Dashboard() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [expenseItems, setExpenseItems] = useState<Expense[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [profitPeriod, setProfitPeriod] = useState<ProfitPeriod>("month");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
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
      listExpenses().catch((err) => {
        console.error("Failed to load expenses", err);
        return [] as Expense[];
      }),
      listOffers().catch(() => [] as Offer[]),
    ]).then(([ordersData, pantryData, expensesData, offersData]) => {
      setOrders(ordersData);
      setPantryItems(pantryData);
      setExpenseItems(expensesData);
      setOffers(offersData);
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

  const filteredOrders = orders.filter((order) => {
    if (!matchesPeriod(order.order_date || order.created_at)) return false;
    if (channelFilter === "direct") return !order.shop_name;
    if (channelFilter === "shop") return Boolean(order.shop_name);
    if (channelFilter === "offers") return Boolean(order.offer_id || order.offer_name);
    return true;
  });

  const totalSales = filteredOrders.reduce((acc, order) => {
    if (order.status === "Pending" && order.payment_status === "Not Paid") return acc;
    return acc + order.price;
  }, 0);

  const pendingCount = filteredOrders.filter((o) => o.status === "Pending").length;
  const completedCount = filteredOrders.filter((o) => o.status === "Completed").length;
  const totalOrders = filteredOrders.length;

  const recordedExpenses = expenseItems
    .filter((item) => matchesPeriod(item.expense_date || item.created_at))
    .reduce((acc, item) => acc + (item.amount || 0), 0);

  const channelOrderExpenses = filteredOrders.reduce((acc, order) => {
    const cost = lookupMenuCost(
      order.product_type,
      order.product_name,
      order.flavour || "",
      order.quantity
    );
    return acc + (cost ?? 0);
  }, 0);

  const pantryExpenses = pantryItems.reduce((acc, item) => acc + (item.cost || 0), 0);
  const expenses =
    channelFilter !== "all"
      ? channelOrderExpenses
      : recordedExpenses > 0
        ? recordedExpenses
        : profitPeriod === "today"
          ? 0
          : pantryExpenses;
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
            channelFilter={channelFilter}
            onChannelFilterChange={setChannelFilter}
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

        {offers.length > 0 && (
          <div className="card" style={{ padding: "18px 20px", marginTop: "18px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: "var(--ink)" }}>
                  Offers &amp; Combo Boxes
                </h2>
                <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--muted)" }}>
                  Orders, sales, and profit per offer in this view
                </p>
              </div>
            </div>
            <div style={{ display: "grid", gap: "10px" }}>
              {offers.map((offer) => {
                const matched = filteredOrders.filter(
                  (o) => o.offer_id === offer.id || (o.offer_name && o.offer_name === offer.name)
                );
                const sales = matched.reduce((acc, o) => acc + o.price, 0);
                const estCost = offer.offer_type === "combo" ? matched.length * offer.combo_cost : 0;
                const offerProfit = Math.max(0, sales - estCost);
                return (
                  <div
                    key={offer.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 12px",
                      borderRadius: "12px",
                      background: "var(--blush)",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--ink)" }}>
                        {offer.name}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                        {matched.length} orders · {offer.is_active ? "Active" : "Paused"}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--ink)" }}>
                        ₹{sales.toLocaleString("en-IN")}
                      </div>
                      {offer.offer_type === "combo" && (
                        <div style={{ fontSize: "0.75rem", color: "var(--hero)", fontWeight: 600 }}>
                          Profit ₹{offerProfit.toLocaleString("en-IN")}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <CakeChart orders={filteredOrders} />
    </div>
  );
}
