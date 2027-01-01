import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Order, Offer, Ingredient, listOrders, listPantry, PantryItem, listExpenses, Expense, listOffers, listIngredients, getDashboardSummary, formatDateDDMMYYYY, countsAsSale, isOpenOrder, formatINR, orderExpenseTitle, bakeryCacheKey } from "../api";
import { lookupMenuCost, lookupMenuPrice } from "../menuPrices";
import { buildOrderReminder, notificationsEnabled, showLocalNotification } from "../notifications";
import {
  AwningHero,
  StatsStrip,
  BestSellers,
  OrdersRing,
  CakeChart,
} from "../components/dashboard";

export type ProfitPeriod = "today" | "month" | "overall";
export type ChannelFilter = "all" | "direct" | "shop" | "offers" | "donated";

function getDonatedAmount(order: Order): number {
  if (order.shop_name || order.offer_id || order.offer_name) return 0;
  const std = lookupMenuPrice(
    order.product_type,
    order.product_name,
    order.flavour || "",
    order.quantity
  );
  if (std !== null && order.price < std) return std - order.price;
  return 0;
}

function getLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const DASHBOARD_CACHE_KEY = "brio_dashboard_cache_v1";

function readDashboardCache() {
  try {
    const raw = localStorage.getItem(bakeryCacheKey(DASHBOARD_CACHE_KEY));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function Dashboard() {
  const navigate = useNavigate();
  const cached = readDashboardCache();
  const [orders, setOrders] = useState<Order[]>(cached?.orders ?? []);
  const [, setPantryItems] = useState<PantryItem[]>(cached?.pantry ?? []);
  const [expenseItems, setExpenseItems] = useState<Expense[]>(cached?.expenses ?? []);
  const [offers, setOffers] = useState<Offer[]>(cached?.offers ?? []);
  const [lowStockItems, setLowStockItems] = useState<Ingredient[]>(
    (cached?.ingredients ?? []).filter((ing: Ingredient) => ing.current_stock <= ing.minimum_stock)
  );
  const [profitPeriod, setProfitPeriod] = useState<ProfitPeriod>("month");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const [showDonatedDetails, setShowDonatedDetails] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const applySummary = (data: {
      orders: Order[];
      pantry: PantryItem[];
      expenses: Expense[];
      offers: Offer[];
      ingredients: Ingredient[];
    }) => {
      setOrders(data.orders);
      setPantryItems(data.pantry);
      setExpenseItems(data.expenses);
      setOffers(data.offers);
      setLowStockItems(
        data.ingredients.filter((ing) => ing.current_stock <= ing.minimum_stock)
      );
      if ("Notification" in window && Notification.permission === "granted" && notificationsEnabled()) {
        const tKey = getLocalDateKey(new Date());
        const lastNotified = localStorage.getItem("brio_notified_date");
        if (lastNotified !== tKey) {
          const reminder = buildOrderReminder(data.orders);
          if (reminder) {
            void showLocalNotification(reminder.title, {
              body: reminder.body,
              tag: "brio-order-reminder",
              data: { url: "/orders" },
            });
          }
          localStorage.setItem("brio_notified_date", tKey);
        }
      }
      try {
        localStorage.setItem(bakeryCacheKey(DASHBOARD_CACHE_KEY), JSON.stringify(data));
      } catch {
        // ignore quota errors
      }
    };

    setLoadError(null);
    getDashboardSummary()
      .then(applySummary)
      .catch(() => {
        Promise.all([
          // Orders are required: if they fail, keep the saved copy instead of showing an empty bakery.
          listOrders(),
          listPantry().catch(() => [] as PantryItem[]),
          listExpenses().catch(() => [] as Expense[]),
          listOffers().catch(() => [] as Offer[]),
          listIngredients().catch(() => [] as Ingredient[]),
        ]).then(([ordersData, pantryData, expensesData, offersData, ingredientsData]) => {
          applySummary({
            orders: ordersData,
            pantry: pantryData,
            expenses: expensesData,
            offers: offersData,
            ingredients: ingredientsData,
          });
        }).catch((err) => {
          setLoadError(err instanceof Error ? err.message : "Could not load the latest data.");
        });
      });
  }, [reloadKey]);

  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const monthKey = todayKey.slice(0, 7);

  const matchesPeriod = (dateStr: string | null | undefined) => {
    if (profitPeriod === "overall") return true;
    if (!dateStr) return false;
    const key = dateStr.slice(0, 10);
    return profitPeriod === "today" ? key === todayKey : key.startsWith(monthKey);
  };

  const matchesChannel = (order: Order) => {
    if (channelFilter === "direct") return !order.shop_name;
    if (channelFilter === "shop") return Boolean(order.shop_name);
    if (channelFilter === "offers") return Boolean(order.offer_id || order.offer_name);
    if (channelFilter === "donated") return getDonatedAmount(order) > 0;
    return true;
  };
  // The cake chart shows one tier per month, so it gets every period for the chosen channel.
  const channelOrders = orders.filter(matchesChannel);
  const filteredOrders = channelOrders.filter((order) => matchesPeriod(order.order_date || order.created_at));

  const totalSales = filteredOrders.reduce((acc, order) => {
    if (!countsAsSale(order)) return acc;
    return acc + order.price;
  }, 0);

  const pendingOrdersList = filteredOrders
    .filter(isOpenOrder)
    .sort((a, b) => (a.delivery_date || "9999").localeCompare(b.delivery_date || "9999"));
  const pendingCount = pendingOrdersList.length;
  const completedCount = filteredOrders.filter((o) => o.status === "Completed" || o.status === "Delivered").length;
  const totalOrders = filteredOrders.filter((o) => o.status !== "Cancelled").length;

  const recordedExpenses = expenseItems
    .filter((item) => matchesPeriod(item.expense_date || item.created_at))
    .reduce((acc, item) => acc + (item.amount || 0), 0);

  // For one channel, use the making-cost expense the Orders page recorded for each of
  // its orders (same title and date); fall back to the menu estimate only when none exists.
  const orderExpensePool = new Map<string, number[]>();
  for (const e of expenseItems) {
    const key = `${e.title}|${(e.expense_date || "").slice(0, 10)}`;
    const list = orderExpensePool.get(key);
    if (list) list.push(e.amount || 0);
    else orderExpensePool.set(key, [e.amount || 0]);
  }
  const channelOrderExpenses = filteredOrders.reduce((acc, order) => {
    if (order.status === "Cancelled") return acc;
    const recorded = orderExpensePool.get(`${orderExpenseTitle(order)}|${(order.order_date || "").slice(0, 10)}`);
    if (recorded && recorded.length > 0) return acc + (recorded.shift() ?? 0);
    const cost = lookupMenuCost(order.product_type, order.product_name, order.flavour || "", order.quantity);
    return acc + (cost ?? 0);
  }, 0);

  // "All" = every expense recorded for the period (the same figure as the Expenses page).
  const expenses = channelFilter !== "all" ? channelOrderExpenses : recordedExpenses;
  const profit = Math.max(0, totalSales - expenses);

  // Offers & combo boxes: sales and profit per offer in this view, including orders
  // whose offer has since been deleted. Combo cost counts boxes ("2 Boxes" = 2).
  const boxesIn = (qty: string) => {
    const n = parseFloat((qty || "").replace(/[^0-9.]/g, " ").trim().split(/\s+/)[0]);
    return Number.isFinite(n) && n > 0 ? n : 1;
  };
  const offerSales = filteredOrders.filter((o) => (o.offer_id || o.offer_name) && countsAsSale(o));
  const claimed = new Set<string>();
  const offerRows = offers.map((offer) => {
    const matched = offerSales.filter((o) => o.offer_id === offer.id || (!o.offer_id && o.offer_name === offer.name));
    matched.forEach((o) => claimed.add(o.id));
    const sales = matched.reduce((acc, o) => acc + o.price, 0);
    const ended = Boolean(offer.end_date && offer.end_date.slice(0, 10) < todayKey);
    return {
      key: offer.id,
      name: offer.name,
      count: matched.length,
      sales,
      state: ended ? "Ended" : offer.is_active ? "Active" : "Paused",
      profit:
        offer.offer_type === "combo"
          ? Math.max(0, sales - matched.reduce((acc, o) => acc + boxesIn(o.quantity) * offer.combo_cost, 0))
          : null,
    };
  });
  const orphans = new Map<string, Order[]>();
  for (const o of offerSales) {
    if (claimed.has(o.id)) continue;
    const name = o.offer_name || "Deleted offer";
    orphans.set(name, [...(orphans.get(name) ?? []), o]);
  }
  for (const [name, list] of orphans) {
    offerRows.push({
      key: `deleted-${name}`,
      name,
      count: list.length,
      sales: list.reduce((acc, o) => acc + o.price, 0),
      state: "Offer deleted",
      profit: null,
    });
  }

  return (
    <>
    {loadError && (
      <div className="load-note" role="alert">
        <p>
          <b>Couldn't load the latest data.</b>{" "}
          {orders.length > 0 ? "Showing what was saved on this device. " : ""}
          {loadError}
        </p>
        <button type="button" className="ghost" onClick={() => setReloadKey((k) => k + 1)}>
          Retry
        </button>
      </div>
    )}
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

        {pendingOrdersList.length > 0 && (
          <div className="card" style={{ padding: "18px 20px", marginBottom: "18px", borderLeft: "4px solid var(--rose)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: "var(--ink)" }}>
                  Orders to Make ({pendingOrdersList.length})
                </h2>
                <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--muted)" }}>
                  Confirmed &amp; pending orders — sorted by delivery date
                </p>
              </div>
              <Link to="/orders" style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--accent-ink)", textDecoration: "none" }}>
                View all →
              </Link>
            </div>
            <div style={{ display: "grid", gap: "8px" }}>
              {pendingOrdersList.slice(0, 5).map((o) => (
                <div
                  key={o.id}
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
                      {o.customer_name} · {o.product_name}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                      {o.flavour ? `${o.flavour} · ` : ""}{o.quantity}
                      {o.delivery_date ? ` · Due ${formatDateDDMMYYYY(o.delivery_date)}` : ""}
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--accent-ink)" }}>
                    ₹{o.price.toLocaleString("en-IN")}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {(() => {
          const periodOrders = orders.filter((o) => matchesPeriod(o.order_date || o.created_at));
          const donatedOrders = periodOrders.filter((o) => getDonatedAmount(o) > 0);
          const totalDonated = donatedOrders.reduce((acc, o) => acc + getDonatedAmount(o), 0);
          if (totalDonated <= 0) return null;
          return (
            <div
              className="card"
              onClick={() => setShowDonatedDetails((v) => !v)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") setShowDonatedDetails((v) => !v);
              }}
              style={{ padding: "16px 20px", marginBottom: "18px", borderLeft: "4px solid var(--peach)", cursor: "pointer" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: "var(--ink)" }}>
                    Donated / Reduced for Others
                  </h2>
                  <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--muted)" }}>
                    {donatedOrders.length} family &amp; friends order{donatedOrders.length === 1 ? "" : "s"} · {showDonatedDetails ? "Click to hide" : "Click to see who"}
                  </p>
                </div>
                <div style={{ fontFamily: "var(--serif)", fontSize: "1.5rem", fontWeight: 700, color: "var(--accent-ink)" }}>
                  ₹{totalDonated.toLocaleString("en-IN")}
                </div>
              </div>
              {showDonatedDetails && (
                <div style={{ display: "grid", gap: "8px", marginTop: "12px", paddingTop: "12px", borderTop: "1px solid var(--line)" }}>
                  {donatedOrders.map((o) => {
                    const donated = getDonatedAmount(o);
                    const standard = o.price + donated;
                    return (
                      <div
                        key={o.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/orders?orderId=${o.id}`);
                        }}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "8px 12px",
                          borderRadius: "10px",
                          background: "var(--blush)",
                          cursor: "pointer",
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--ink)" }}>
                            {o.customer_name} · {o.product_name}
                          </div>
                          <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                            {o.flavour ? `${o.flavour} · ` : ""}{o.quantity}
                          </div>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--ink)" }}>
                            ₹{standard.toLocaleString("en-IN")} / ₹{o.price.toLocaleString("en-IN")}
                          </div>
                          <div style={{ fontWeight: 700, fontSize: "0.78rem", color: "var(--accent-ink)" }}>
                            -₹{donated.toLocaleString("en-IN")}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {lowStockItems.length > 0 && (
          <div className="card" style={{ padding: "14px 20px", marginBottom: "18px", borderLeft: "4px solid #dc2626" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#dc2626" }}>
                  Low Stock Alert ({lowStockItems.length} ingredient{lowStockItems.length === 1 ? "" : "s"})
                </div>
                <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                  {lowStockItems.slice(0, 4).map((i) => `${i.name} (${i.current_stock} ${i.unit})`).join(" · ")}
                </div>
              </div>
              <Link to="/pantry" style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--accent-ink)", textDecoration: "none", whiteSpace: "nowrap" }}>
                Restock →
              </Link>
            </div>
          </div>
        )}

        <div className="lower">
          <BestSellers orders={filteredOrders} period={profitPeriod} />
          <OrdersRing
            totalOrders={totalOrders}
            completedCount={completedCount}
            pendingCount={pendingCount}
          />
        </div>

        {offerRows.length > 0 && (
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
              {offerRows.map((row) => {
                return (
                  <div
                    key={row.key}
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
                        {row.name}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                        {row.count} {row.count === 1 ? "order" : "orders"} · {row.state}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--ink)" }}>
                        {formatINR(row.sales)}
                      </div>
                      {row.profit !== null && (
                        <div style={{ fontSize: "0.75rem", color: "var(--accent-ink)", fontWeight: 600 }}>
                          Profit {formatINR(row.profit)}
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

      <CakeChart orders={channelOrders} />
    </div>
    </>
  );
}
