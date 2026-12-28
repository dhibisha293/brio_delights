import { useState, useEffect, useMemo } from "react";
import {
  ShoppingCart,
  Search,
  Plus,
  Edit2,
  Trash2,
  Clock,
  CheckCircle,
  X,
  AlertTriangle,
  DollarSign,
  Package,
} from "lucide-react";
import { Order, Offer, listOrders, addOrder, updateOrder, deleteOrder, addExpense, listExpenses, updateExpense, deleteExpense, listOffers, formatDateDDMMYYYY } from "../api";
import { lookupMenuPrice, lookupMenuCost } from "../menuPrices";

const CAKE_FLAVOURS = [
  "Vanilla", "Black Forest", "White Forest", "Chocolate", "Red Velvet",
  "Rose Milk", "Blackcurrant", "Strawberry", "Butterscotch", "Blueberry",
  "Semi Choco Truffle", "Cookies & Cream", "KitKat", "Vancho",
  "Honey & Almond", "Nuts", "Oreo", "Spanish Delight",
  "White Chocolate Truffle", "Pistachio", "Tender Coconut", "Gulab Jamun",
  "Nutty Bubble", "Choco Truffle", "Rasmalai", "Ferrero Rocher", "Raffaello",
];

const BENTO_FLAVOURS = [
  "Vanilla", "Chocolate", "Red Velvet", "Black Forest", "Rose Milk", "Oreo",
  "Nutty Bubble", "Honey & Almond", "White Forest", "Butterscotch",
  "Blackcurrant", "Strawberry", "Pistachio", "Badam", "Blueberry",
  "Tender Coconut", "Choco Truffle", "KitKat", "Gulab Jamun", "Rasmalai",
  "White Chocolate Truffle",
];

const BROWNIE_FLAVOURS = [
  "Classic Brownie", "Triple Chocolate Brownie", "Nuts Brownie", "Blondie",
  "Blondie with Milk Chocolate", "Pista Brownie", "Rosemilk Brownie",
  "Assorted Brownie with Triple Chocolate Frosting", "Brookie", "Browndie",
];

function getFlavoursForType(productType: string): string[] {
  if (productType === "Cake" || productType === "Piece Cake") return CAKE_FLAVOURS;
  if (productType === "Bento Cake") return BENTO_FLAVOURS;
  if (productType === "Brownie") return BROWNIE_FLAVOURS;
  return Array.from(new Set([...CAKE_FLAVOURS, ...BROWNIE_FLAVOURS]));
}

const ORDERS_CACHE_KEY = "brio_orders_cache_v1";

function readOrdersCache(): Order[] {
  try {
    const raw = localStorage.getItem(ORDERS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function Orders() {
  const [orders, setOrders] = useState<Order[]>(readOrdersCache);
  const [offers, setOffers] = useState<Offer[]>([]);
  // Only show the spinner when there is nothing cached to show yet.
  const [isLoading, setIsLoading] = useState(() => readOrdersCache().length === 0);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Order Confirmed");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);

  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);

  const [designExtra, setDesignExtra] = useState("0");
  const [makingExpense, setMakingExpense] = useState("");
  const [itemCount, setItemCount] = useState("1");
  const [orderSource, setOrderSource] = useState<"WhatsApp" | "Instagram" | "Direct">("WhatsApp");
  const [saveAction, setSaveAction] = useState<"save" | "whatsapp" | "copy">("save");

  const dispatchOrderMessage = (text: string, phoneRaw?: string | null, action: "save" | "whatsapp" | "copy" = saveAction) => {
    if (action === "save") return;
    if (action === "copy") {
      navigator.clipboard?.writeText(text).catch(() => {});
      return;
    }
    const digits = (phoneRaw || "").replace(/\D/g, "");
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const url = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };
  const [queuedItems, setQueuedItems] = useState<
    Array<{
      product_type: string;
      product_name: string;
      flavour: string;
      quantity: string;
      price: string;
      makingExpense: string;
    }>
  >([]);

  const applyMenuPrice = (next: typeof formData, extraStr = designExtra, countStr = itemCount) => {
    const extra = Math.max(0, parseFloat(extraStr) || 0);
    const count = Math.max(1, parseInt(countStr, 10) || 1);
    const cost = lookupMenuCost(next.product_type, next.product_name, next.flavour, next.quantity);
    if (cost !== null) {
      setMakingExpense(String((cost + extra) * count));
    }
    const base = lookupMenuPrice(next.product_type, next.product_name, next.flavour, next.quantity);
    if (base !== null) {
      return { ...next, price: String((base + extra) * count) };
    }
    return next;
  };

  const [formData, setFormData] = useState({
    customer_name: "",
    customer_phone: "",
    product_type: "Cake",
    product_name: "",
    flavour: "",
    quantity: "",
    price: "",
    order_date: new Date().toISOString().split("T")[0],
    delivery_date: "",
    delivery_time: "",
    status: "",
    payment_status: "",
    advance_amount: "",
    shop_name: "",
    offer_id: "",
    offer_name: "",
    notes: "",
  });

  const loadOrders = async () => {
    if (orders.length === 0) setIsLoading(true);
    try {
      const data = await listOrders();
      setOrders(data);
      try {
        localStorage.setItem(ORDERS_CACHE_KEY, JSON.stringify(data));
      } catch {
        // ignore quota errors
      }
    } catch (err: any) {
      setError(err.message || "Failed to load orders");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    listOffers().then(setOffers).catch(() => {});
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      openForm();
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get("orderId");
    if (orderId && orders.length > 0) {
      const found = orders.find((o) => o.id === orderId);
      if (found) {
        setSelectedOrder(found);
        setTimeout(() => {
          document.getElementById(`order-${orderId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 100);
      }
    }
  }, [orders]);

  const openForm = (order?: Order) => {
    if (order) {
      setEditingOrder(order);
      setFormData({
        customer_name: order.customer_name,
        customer_phone: order.customer_phone || "",
        product_type: order.product_type,
        product_name: order.product_name,
        flavour: order.flavour || "",
        quantity: order.quantity,
        price: order.price.toString(),
        order_date: order.order_date,
        delivery_date: order.delivery_date || "",
        delivery_time: "",
        status: order.status,
        payment_status: order.payment_status,
        advance_amount: order.advance_amount ? order.advance_amount.toString() : "",
        shop_name: order.shop_name || "",
        offer_id: order.offer_id || "",
        offer_name: order.offer_name || "",
        notes: order.notes || "",
      });
    } else {
      setQueuedItems([]);
      setEditingOrder(null);
      setFormData({
        customer_name: "",
        customer_phone: "",
        product_type: "Cake",
        product_name: "",
        flavour: "",
        quantity: "",
        price: "",
        order_date: new Date().toISOString().split("T")[0],
        delivery_date: "",
        delivery_time: "",
        status: "",
        payment_status: "",
        advance_amount: "",
        shop_name: "",
        offer_id: "",
        offer_name: "",
        notes: "",
      });
    }
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const effectiveCustomerName =
        formData.customer_name.trim() || formData.shop_name.trim() || "Walk-in Customer";

      const payload = {
        customer_name: effectiveCustomerName,
        customer_phone: formData.customer_phone || null,
        product_type: formData.product_type,
        product_name: formData.product_name.trim() || formData.offer_name || formData.product_type,
        flavour: formData.flavour || null,
        quantity: formData.quantity,
        price: parseFloat(formData.price),
        order_date: formData.order_date,
        delivery_date: formData.delivery_date || null,
        status: formData.status,
        payment_status: formData.payment_status,
        advance_amount: formData.advance_amount ? parseFloat(formData.advance_amount) : null,
        shop_name: formData.shop_name.trim() || null,
        offer_id: formData.offer_id || null,
        offer_name: formData.offer_name || null,
        notes: formData.notes || null,
      };

      if (editingOrder) {
        await updateOrder(editingOrder.id, payload);
        const expAmt = parseFloat(makingExpense);
        if (!Number.isNaN(expAmt) && expAmt > 0) {
          const parts = [payload.flavour, payload.quantity].filter(Boolean).join(" · ");
          const expTitle = `Order: ${payload.product_name}${parts ? ` (${parts})` : ""}`;
          const existingExps = await listExpenses({
            start_date: payload.order_date,
            end_date: payload.order_date,
          }).catch(() => []);
          const match = existingExps.find((e) => e.title === expTitle);
          if (match) {
            await updateExpense(match.id, {
              title: expTitle,
              category: "Ingredients",
              amount: expAmt,
              expense_date: payload.order_date,
            }).catch(() => {});
          } else {
            await addExpense({
              title: expTitle,
              category: "Ingredients",
              amount: expAmt,
              expense_date: payload.order_date,
            }).catch(() => {});
          }
        }
        const activeBakery = (() => {
          try {
            return JSON.parse(localStorage.getItem("brio_bakery_profile") || "{}").bakery_name || "Brio Delights";
          } catch {
            return "Brio Delights";
          }
        })();
        const adv = payload.advance_amount ?? 0;
        const bal = Math.max(0, payload.price - adv);
        let msgLines: (string | null)[];
        if (payload.status === "Delivered" && payload.payment_status !== "Paid") {
          msgLines = [
            `Thank you for ordering from *${activeBakery}*, ${payload.customer_name}!`,
            `Your order (${payload.product_name} · ${payload.quantity}) has been *Delivered*.`,
            `Your payment is still pending — please pay the balance of *₹${bal.toLocaleString("en-IN")}* at your convenience. Thank you!`,
          ];
        } else if (payload.status === "Delivered" && payload.payment_status === "Paid") {
          msgLines = [
            `Thank you so much for ordering from *${activeBakery}*, ${payload.customer_name}! 🎂`,
            `Your order (${payload.product_name} · ${payload.quantity}) has been *Delivered* and payment (*₹${payload.price.toLocaleString("en-IN")}*) is complete.`,
            `We hope you love every bite and look forward to serving you again!`,
          ];
        } else if (payload.status === "Order Confirmed") {
          msgLines = [
            `Hello ${payload.customer_name}! ✅`,
            `Your order (${payload.product_name} · ${payload.quantity}) is *Order Confirmed* in *${activeBakery}*.`,
            `Thank you for your order! ${payload.delivery_date ? `Your order will be completed on *${formatDateDDMMYYYY(payload.delivery_date)}*.` : "Your order will be completed as soon as possible."}`,
          ];
        } else if (payload.status === "Completed") {
          msgLines = [
            `Hello ${payload.customer_name}! ✨`,
            `Your order (${payload.product_name} · ${payload.quantity}) is *Completed* at *${activeBakery}*!`,
            `Please come and pick up your order. Thank you! ${payload.payment_status !== "Paid" ? `Balance due: *₹${bal.toLocaleString("en-IN")}*.` : ""} 🎂`,
          ];
        } else {
          msgLines = [
            `*${activeBakery} — Order Update*`,
            `Customer: ${payload.customer_name}`,
            `Item: ${payload.product_name} (${payload.quantity})`,
            `Total: ₹${payload.price.toLocaleString("en-IN")}`,
            payload.payment_status !== "Paid" ? `Balance Due: ₹${bal.toLocaleString("en-IN")}` : `Payment: Paid`,
            `Status: ${payload.status}`,
          ];
        }
        const text = msgLines.filter(Boolean).join("\n");
        dispatchOrderMessage(text, payload.customer_phone);
      } else {
        const itemsToSave = [
          ...queuedItems,
          {
            product_type: formData.product_type,
            product_name: formData.product_name,
            flavour: formData.flavour,
            quantity: formData.quantity,
            price: formData.price,
            makingExpense,
          },
        ];

        for (const item of itemsToSave) {
          const itemPayload = {
            ...payload,
            product_type: item.product_type,
            product_name: item.product_name.trim() || formData.offer_name || item.product_type,
            flavour: item.flavour || null,
            quantity: item.quantity,
            price: parseFloat(item.price),
          };
          await addOrder(itemPayload);
          const expAmt = parseFloat(item.makingExpense);
          if (!Number.isNaN(expAmt) && expAmt > 0) {
            const parts = [itemPayload.flavour, itemPayload.quantity].filter(Boolean).join(" · ");
            await addExpense({
              title: `Order: ${itemPayload.product_name}${parts ? ` (${parts})` : ""}`,
              category: "Ingredients",
              amount: expAmt,
              expense_date: itemPayload.order_date,
            }).catch((err) => console.error("Failed to auto-record order expense", err));
          }
        }
        setQueuedItems([]);

        {
          const activeBakery = (() => {
            try {
              return JSON.parse(localStorage.getItem("brio_bakery_profile") || "{}").bakery_name || "Brio Delights";
            } catch {
              return "Brio Delights";
            }
          })();
          const adv = payload.advance_amount ?? 0;
          const totalSum = itemsToSave.reduce((acc, it) => acc + (parseFloat(it.price) || 0), 0);
          const bal = Math.max(0, totalSum - adv);
          const itemNames = itemsToSave
            .map((it) => `${it.product_name || payload.product_name}${it.flavour ? ` - ${it.flavour}` : ""} (${it.quantity})`)
            .join(", ");
          const deliveryStr = payload.delivery_date
            ? `${formatDateDDMMYYYY(payload.delivery_date)}${formData.delivery_time ? ` at ${formData.delivery_time}` : ""}`
            : null;
          const lines = [
            `Hello ${payload.customer_name}! ✅`,
            `Your order is *${payload.status}* in *${activeBakery}*.`,
            `Items: ${itemNames}`,
            `Order Date: ${formatDateDDMMYYYY(payload.order_date)}`,
            deliveryStr ? `Delivery: ${deliveryStr}` : null,
            `Total: ₹${totalSum.toLocaleString("en-IN")}`,
            adv > 0 ? `Advance Paid: ₹${adv.toLocaleString("en-IN")}` : `Advance: Not Paid`,
            payload.payment_status !== "Paid" ? `Balance Due: ₹${bal.toLocaleString("en-IN")}` : `Payment: Paid`,
            `Thank you for your order! ${payload.delivery_date ? `Your order will be completed on *${formatDateDDMMYYYY(payload.delivery_date)}*.` : "Your order will be completed as soon as possible."}`,
          ].filter(Boolean).join("\n");
          dispatchOrderMessage(lines, payload.customer_phone);
        }
      }
      setIsFormOpen(false);
      loadOrders();
    } catch (err: any) {
      alert(err.message || "Failed to save order");
    }
  };

  const handleDelete = async () => {
    if (!orderToDelete) return;
    try {
      await deleteOrder(orderToDelete.id);
      const parts = [orderToDelete.flavour, orderToDelete.quantity].filter(Boolean).join(" · ");
      const expectedTitle = `Order: ${orderToDelete.product_name}${parts ? ` (${parts})` : ""}`;
      const exps = await listExpenses({
        start_date: orderToDelete.order_date,
        end_date: orderToDelete.order_date,
      }).catch(() => []);
      const match = exps.find((e) => e.title === expectedTitle);
      if (match) {
        await deleteExpense(match.id).catch(() => {});
      }
      setIsDeleteOpen(false);
      setOrderToDelete(null);
      loadOrders();
    } catch (err: any) {
      alert(err.message || "Failed to delete order");
    }
  };

  const viewDetails = (order: Order) => {
    setSelectedOrder(order);
    setIsDetailsOpen(true);
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchesSearch =
        o.customer_name.toLowerCase().includes(search.toLowerCase()) ||
        o.product_name.toLowerCase().includes(search.toLowerCase()) ||
        (o.flavour && o.flavour.toLowerCase().includes(search.toLowerCase()));
      const matchesStatus = statusFilter === "All" || o.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [orders, search, statusFilter]);

  const totalSales = orders.reduce((acc, o) => {
    if (o.status === "Pending" && o.payment_status === "Not Paid") return acc;
    return acc + o.price;
  }, 0);
  const pendingOrders = orders.filter((o) => o.status === "Pending").length;
  const completedOrders = orders.filter((o) => o.status === "Completed").length;

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Pending":         return "bg-amber-100 text-amber-800";
      case "Order Confirmed": return "bg-sky-100 text-sky-800";
      case "Completed":       return "bg-rose-100 text-rose-700";
      case "Delivered": return "bg-emerald-100 text-emerald-800";
      default:          return "bg-gray-100 text-gray-600";
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-lav-900">Orders</h1>
          <p className="mt-2 text-lav-700">Manage your bakery orders.</p>
        </div>
        <button
          onClick={() => openForm()}
          className="flex items-center justify-center gap-2 rounded-xl bg-lav-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-lav-700 shadow-md shadow-lav-500/20"
        >
          <Plus className="h-5 w-5" />
          Add Order
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-lav-100 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-lav-50" style={{ color: "var(--rose)" }}>
              <ShoppingCart className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-lav-600">Total Orders</p>
              <p className="text-2xl font-bold text-lav-900">{orders.length}</p>
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-lav-100 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl" style={{ background: "var(--blush)", color: "var(--hero)" }}>
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-lav-600">Pending</p>
              <p className="text-2xl font-bold text-lav-900">{pendingOrders}</p>
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-lav-100 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl" style={{ background: "rgba(61,184,140,0.12)", color: "var(--mint)" }}>
              <CheckCircle className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-lav-600">Completed</p>
              <p className="text-2xl font-bold text-lav-900">{completedOrders}</p>
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-lav-100 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl" style={{ background: "rgba(255,180,130,0.18)", color: "var(--peach)" }}>
              <DollarSign className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-lav-600">Total Sales</p>
              <p className="text-2xl font-bold text-lav-900">₹{totalSales.toFixed(2)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filters and List */}
      <div className="rounded-2xl bg-white shadow-sm border border-lav-200 overflow-hidden">
        <div className="border-b border-lav-100 bg-lav-50/50 p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-lav-400" />
              <input
                type="text"
                placeholder="Search by customer, product, or flavour..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-lav-200 py-2.5 pl-10 pr-4 text-sm focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-xl border border-lav-200 bg-white py-2.5 pl-4 pr-10 text-sm focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500 sm:w-auto"
            >
              <option value="All">All Statuses</option>
              <option value="Order Confirmed">Order Confirmed</option>
              <option value="Completed">Completed</option>
              <option value="Delivered">Delivered</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-lav-600">Loading orders...</div>
        ) : error ? (
          <div className="p-8 text-center text-red-500">{error}</div>
        ) : filteredOrders.length === 0 ? (
          <div className="p-12 text-center">
            <Package className="mx-auto h-12 w-12 text-lav-300" />
            <h3 className="mt-4 text-lg font-medium text-lav-900">No orders found</h3>
            <p className="mt-2 text-lav-500">Add an order to get started or change your search filters.</p>
          </div>
        ) : (
          <>
            <div className="space-y-3 p-3 sm:hidden">
              {filteredOrders.map((order) => (
                <article
                  key={order.id}
                  className="rounded-2xl border border-lav-100 bg-lav-50/60 p-4 shadow-sm"
                  onClick={() => viewDetails(order)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-lav-900">{order.customer_name}</p>
                      <p className="mt-1 truncate text-sm text-lav-700">{order.product_name}</p>
                      <p className="mt-0.5 text-xs text-lav-500">
                        {order.product_type}{order.flavour ? ` · ${order.flavour}` : ""}{order.offer_name ? ` · Offer: ${order.offer_name}` : ""}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${getStatusColor(order.status)}`}>
                      {order.status}
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-lav-200/70 pt-3 text-xs">
                    <div>
                      <p className="text-lav-500">Qty</p>
                      <p className="mt-1 font-medium text-lav-900">{order.quantity}</p>
                    </div>
                    <div>
                      <p className="text-lav-500">Price</p>
                      <p className="mt-1 font-medium text-lav-900">₹{order.price.toFixed(2)}</p>
                    </div>
                    <div>
                      <p className="text-lav-500">Ordered</p>
                      <p className="mt-1 font-medium text-lav-900">{new Date(order.order_date).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      aria-label={`Edit order for ${order.customer_name}`}
                      onClick={() => openForm(order)}
                      className="rounded-lg p-2 text-lav-500 hover:bg-lav-100 hover:text-lav-700"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      aria-label={`Delete order for ${order.customer_name}`}
                      onClick={() => {
                        setOrderToDelete(order);
                        setIsDeleteOpen(true);
                      }}
                      className="rounded-lg p-2 text-red-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-sm text-lav-700">
                <thead className="bg-lav-50 text-xs font-semibold uppercase tracking-wider text-lav-500">
                  <tr>
                    <th className="px-6 py-4">Customer</th>
                    <th className="px-6 py-4">Product</th>
                    <th className="px-6 py-4">Qty</th>
                    <th className="px-6 py-4">Price</th>
                    <th className="px-6 py-4">Date</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-lav-100">
                  {filteredOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-lav-50/50 transition-colors cursor-pointer" onClick={() => viewDetails(order)}>
                      <td className="whitespace-nowrap px-6 py-4 font-medium text-lav-900">
                        {order.customer_name}
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-medium text-lav-900">{order.product_name}</div>
                        {order.flavour && <div className="text-xs text-lav-500">{order.flavour}</div>}
                        <div className="text-xs text-lav-400">
                          {order.product_type}{order.offer_name ? ` · Offer: ${order.offer_name}` : ""}
                        </div>
                      </td>
                      <td className="px-6 py-4">{order.quantity}</td>
                      <td className="whitespace-nowrap px-6 py-4 font-medium text-lav-900">
                        ₹{order.price.toFixed(2)}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        {new Date(order.order_date).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${getStatusColor(order.status)}`}>
                          {order.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => openForm(order)}
                            className="rounded-lg p-2 text-lav-500 hover:bg-lav-100 hover:text-lav-700"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => {
                              setOrderToDelete(order);
                              setIsDeleteOpen(true);
                            }}
                            className="rounded-lg p-2 text-red-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Form Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-lav-900/40 p-4 backdrop-blur-sm sm:p-6">
          <div className="max-h-full w-full max-w-2xl overflow-y-auto rounded-3xl bg-white shadow-xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-lav-100 bg-white/80 px-6 py-4 backdrop-blur-md">
              <h2 className="text-xl font-bold text-lav-900">
                {editingOrder ? "Edit Order" : "Add New Order"}
              </h2>
              <button
                onClick={() => setIsFormOpen(false)}
                className="rounded-full p-2 text-lav-400 hover:bg-lav-100 hover:text-lav-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6">
              <div className="space-y-6">

                {/* Customer Details */}
                <div>
                  <h3 className="text-lg font-medium text-lav-900 mb-4">Customer Details</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Name *</label>
                      <input
                        type="text"
                        required
                        value={formData.customer_name}
                        onChange={(e) => setFormData({ ...formData, customer_name: e.target.value })}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Phone</label>
                      <input
                        type="tel"
                        value={formData.customer_phone}
                        onChange={(e) => setFormData({ ...formData, customer_phone: e.target.value })}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                  </div>
                </div>

                <hr className="border-lav-100" />

                {/* Product Details */}
                <div>
                  <h3 className="text-lg font-medium text-lav-900 mb-4">Product Details</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium text-lav-700 mb-1">Offer / Combo Box</label>
                      <select
                        value={formData.offer_id}
                        onChange={(e) => {
                          const id = e.target.value;
                          const offer = offers.find((o) => o.id === id);
                          if (!offer) {
                            setFormData({ ...formData, offer_id: "", offer_name: "" });
                            return;
                          }
                          if (offer.offer_type === "combo") {
                            setMakingExpense(String(offer.combo_cost));
                            setFormData({
                              ...formData,
                              offer_id: offer.id,
                              offer_name: offer.name,
                              product_type: "Combo",
                              product_name: offer.name,
                              quantity: "1 Box",
                              price: String(offer.combo_price),
                            });
                          } else {
                            const currentPrice = parseFloat(formData.price) || 0;
                            const discounted =
                              offer.offer_type === "percent"
                                ? Math.round(currentPrice * (1 - offer.discount_value / 100))
                                : Math.max(0, currentPrice - offer.discount_value);
                            setFormData({
                              ...formData,
                              offer_id: offer.id,
                              offer_name: offer.name,
                              price: currentPrice > 0 ? String(discounted) : formData.price,
                            });
                          }
                        }}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500 bg-white"
                      >
                        <option value="">No offer</option>
                        {offers.filter((o) => o.is_active).map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name} (
                            {o.offer_type === "percent"
                              ? `${o.discount_value}% off`
                              : o.offer_type === "flat"
                                ? `₹${o.discount_value} off`
                                : `Combo ₹${o.combo_price}`}
                            )
                          </option>
                        ))}
                      </select>
                    </div>
                    {offers.find((o) => o.id === formData.offer_id)?.offer_type !== "combo" && (
                      <>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Product Type *</label>
                      <select
                        required
                        value={formData.product_type}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          const allowed = getFlavoursForType(nextType);
                          const nextFlavour = allowed.includes(formData.flavour) ? formData.flavour : "";
                          const nextQty = nextType === "Bento Cake" ? "1/4 KG" : formData.quantity;
                          const nextProductName =
                            nextType === "Cake"
                              ? "Custom Cake"
                              : nextType === "Piece Cake"
                                ? "Piece Cake"
                                : nextType === "Bento Cake"
                                  ? "Bento Cake"
                                  : nextType === "Plum Cake"
                                    ? "Plum Cake"
                                    : nextType === "Brownie"
                                      ? "Brownie Piece"
                                      : formData.product_name;
                          setFormData(applyMenuPrice({ ...formData, product_type: nextType, product_name: nextProductName, flavour: nextFlavour, quantity: nextQty }));
                        }}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      >
                        <option value="Cake">Cake</option>
                        <option value="Piece Cake">Piece Cake</option>
                        <option value="Bento Cake">Bento Cake</option>
                        <option value="Plum Cake">Plum Cake</option>
                        <option value="Brownie">Brownie</option>
                        <option value="Cupcake">Cupcake</option>
                        <option value="Cookie">Cookie</option>
                        <option value="Puff">Puff</option>
                        <option value="Dessert">Dessert</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Product Name</label>
                      <select
                        value={formData.product_name}
                        onChange={(e) => setFormData(applyMenuPrice({ ...formData, product_name: e.target.value }))}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500 bg-white"
                      >
                        <option value="">Select a product...</option>
                        <option value="Bento Cake">Bento Cake</option>
                        <option value="Birthday Cake">Birthday Cake</option>
                        <option value="Anniversary Cake">Anniversary Cake</option>
                        <option value="Baby Shower Cake">Baby Shower Cake</option>
                        <option value="Wedding Cake">Wedding Cake</option>
                        <option value="Custom Cake">Custom Cake</option>
                        <option value="Brownie Tub">Brownie Tub</option>
                        <option value="Brownie Piece">Brownie Piece</option>
                        <option value="Brownie Slab">Brownie Slab</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Flavour</label>
                      <select
                        value={formData.flavour}
                        onChange={(e) => setFormData(applyMenuPrice({ ...formData, flavour: e.target.value }))}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500 bg-white"
                      >
                        <option value="">Select a flavour...</option>
                        {getFlavoursForType(formData.product_type).map((flavour) => (
                          <option key={flavour} value={flavour}>{flavour}</option>
                        ))}
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Quantity *</label>
                      <select
                        required
                        value={formData.quantity}
                        onChange={(e) => setFormData(applyMenuPrice({ ...formData, quantity: e.target.value }))}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500 bg-white"
                      >
                        <option value="">Select quantity...</option>
                        <option value="1/4 KG">1/4 KG</option>
                        <option value="1/2 KG">1/2 KG</option>
                        <option value="1 KG">1 KG</option>
                        <option value="1.5 KG">1.5 KG</option>
                        <option value="2 KG">2 KG</option>
                        <option value="2.5 KG">2.5 KG</option>
                        <option value="3 KG">3 KG</option>
                        <option value="4 KG">4 KG</option>
                        <option value="5 KG">5 KG</option>
                        <option value="1 Box">1 Box</option>
                        <option value="2 Boxes">2 Boxes</option>
                        <option value="Bento">Bento</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                      </>
                    )}
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">No. of Boxes / Units (Bulk)</label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={itemCount}
                        onChange={(e) => {
                          const val = e.target.value;
                          setItemCount(val);
                          const count = Math.max(1, parseInt(val, 10) || 1);
                          const selectedOffer = offers.find((o) => o.id === formData.offer_id);
                          if (selectedOffer?.offer_type === "combo") {
                            setMakingExpense(String(selectedOffer.combo_cost * count));
                            setFormData((prev) => ({
                              ...prev,
                              quantity: `${count} Box${count > 1 ? "es" : ""}`,
                              price: String(selectedOffer.combo_price * count),
                            }));
                          } else {
                            setFormData((prev) => applyMenuPrice(prev, designExtra, val));
                          }
                        }}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Design / Customisation Extra (₹)</label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        placeholder="0"
                        value={designExtra}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDesignExtra(val);
                          setFormData((prev) => applyMenuPrice(prev, val));
                        }}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Order For (Channel)</label>
                      <select
                        value={
                          !formData.shop_name
                            ? "direct"
                            : formData.shop_name === "Hypermarket"
                              ? "hypermarket"
                              : "other"
                        }
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "direct") setFormData({ ...formData, shop_name: "" });
                          else if (v === "hypermarket") setFormData({ ...formData, shop_name: "Hypermarket" });
                          else setFormData({ ...formData, shop_name: "Shop" });
                        }}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500 bg-white"
                      >
                        <option value="direct">Direct (Our Own)</option>
                        <option value="hypermarket">Hypermarket</option>
                        <option value="other">Other Shop</option>
                      </select>
                      {formData.shop_name && formData.shop_name !== "Hypermarket" && (
                        <input
                          type="text"
                          placeholder="Enter shop name..."
                          value={formData.shop_name === "Shop" ? "" : formData.shop_name}
                          onChange={(e) => setFormData({ ...formData, shop_name: e.target.value || "Shop" })}
                          className="mt-2 w-full rounded-xl border border-lav-200 px-4 py-2 text-sm focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Estimated Making Expense (₹) *</label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        required
                        placeholder="Enter making expense"
                        value={makingExpense}
                        onChange={(e) => setMakingExpense(e.target.value)}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Total Price (₹) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={formData.price}
                        onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">
                      {queuedItems.length > 0 && (
                        <div className="rounded-xl bg-lav-50 p-3 text-xs space-y-1.5">
                          <div className="font-semibold text-lav-800">
                            Items added to this order ({queuedItems.length}):
                          </div>
                          {queuedItems.map((q, idx) => (
                            <div key={idx} className="flex justify-between gap-2 text-lav-700">
                              <span>{q.product_name} ({q.flavour || q.product_type} · {q.quantity})</span>
                              <span className="font-semibold whitespace-nowrap">
                                ₹{q.price}
                                {q.makingExpense ? ` · Exp ₹${q.makingExpense}` : ""}
                              </span>
                            </div>
                          ))}
                          {(() => {
                            const queuedTotalPrice = queuedItems.reduce((sum, q) => sum + (parseFloat(q.price) || 0), 0);
                            const queuedTotalExp = queuedItems.reduce((sum, q) => sum + (parseFloat(q.makingExpense) || 0), 0);
                            const curPrice = parseFloat(formData.price) || 0;
                            const curExp = parseFloat(makingExpense) || 0;
                            const totalPrice = queuedTotalPrice + curPrice;
                            const totalExp = queuedTotalExp + curExp;
                            return (
                              <div className="mt-2 pt-2 border-t border-lav-200 flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-lav-900">
                                <span>Total ({queuedItems.length + (curPrice > 0 || curExp > 0 ? 1 : 0)} items)</span>
                                <span className="whitespace-nowrap">
                                  Total Price: ₹{totalPrice.toLocaleString("en-IN")} · Total Expense: ₹{totalExp.toLocaleString("en-IN")}
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (!formData.product_name || !formData.quantity || !formData.price) {
                            setError("Please select a product name, quantity, and price before adding another item.");
                            return;
                          }
                          setQueuedItems((prev) => [
                            ...prev,
                            {
                              product_type: formData.product_type,
                              product_name: formData.product_name,
                              flavour: formData.flavour,
                              quantity: formData.quantity,
                              price: formData.price,
                              makingExpense,
                            },
                          ]);
                          setFormData((prev) => ({
                            ...prev,
                            product_name: "",
                            flavour: "",
                            quantity: "",
                            price: "",
                          }));
                          setMakingExpense("");
                          setDesignExtra("0");
                          setItemCount("1");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-lav-300 px-3 py-1.5 text-xs font-semibold text-lav-700 hover:bg-lav-50"
                      >
                        + Add another item (Cake / Brownie / Bento)
                      </button>
                  </div>
                </div>

                <hr className="border-lav-100" />

                {/* Order Status & Dates */}
                <div>
                  <h3 className="text-lg font-medium text-lav-900 mb-4">Dates & Status</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Order Date *</label>
                      <input
                        type="date"
                        required
                        value={formData.order_date}
                        onChange={(e) => setFormData({ ...formData, order_date: e.target.value })}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Delivery/Pickup Date</label>
                      <input
                        type="date"
                        value={formData.delivery_date}
                        onChange={(e) => setFormData({ ...formData, delivery_date: e.target.value })}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Delivery Time (Optional)</label>
                      <input
                        type="text"
                        placeholder="e.g. 10:00 AM"
                        value={formData.delivery_time}
                        onChange={(e) => setFormData({ ...formData, delivery_time: e.target.value })}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Order Source</label>
                      <select
                        value={orderSource}
                        onChange={(e) => setOrderSource(e.target.value as "WhatsApp" | "Instagram" | "Direct")}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500 bg-white"
                      >
                        <option value="WhatsApp">WhatsApp (Auto-open chat)</option>
                        <option value="Instagram">Instagram (Copy message &amp; open DM)</option>
                        <option value="Direct">Direct / Walk-in (No message)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Order Status *</label>
                      <select
                        required
                        value={formData.status}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      >
                        <option value="">Select status...</option>
                        <option value="Order Confirmed">Order Confirmed</option>
                        <option value="Completed">Completed</option>
                        <option value="Delivered">Delivered</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Payment Status *</label>
                      <select
                        required
                        value={formData.payment_status}
                        onChange={(e) => setFormData({ ...formData, payment_status: e.target.value })}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      >
                        <option value="">Select payment status...</option>
                        <option value="Not Paid">Not Paid</option>
                        <option value="Partially Paid">Partially Paid</option>
                        <option value="Paid">Paid</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-lav-700 mb-1">Advance Amount (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={
                          (() => {
                            const total =
                              queuedItems.reduce((sum, q) => sum + (parseFloat(q.price) || 0), 0) +
                              (parseFloat(formData.price) || 0);
                            return total > 0 ? total : undefined;
                          })()
                        }
                        value={formData.advance_amount}
                        onChange={(e) => setFormData({ ...formData, advance_amount: e.target.value })}
                        className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                      />
                    </div>
                  </div>
                </div>

                <hr className="border-lav-100" />

                {/* Notes */}
                <div>
                  <label className="block text-sm font-medium text-lav-700 mb-1">Notes</label>
                  <textarea
                    rows={3}
                    placeholder="Any special instructions..."
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full rounded-xl border border-lav-200 px-4 py-2.5 focus:border-lav-500 focus:outline-none focus:ring-1 focus:ring-lav-500"
                  />
                </div>

              </div>
              <div className="mt-8 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="rounded-xl px-5 py-2.5 text-sm font-medium text-lav-600 transition-colors hover:bg-lav-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  onClick={() => setSaveAction("save")}
                  className="rounded-xl border border-lav-300 bg-white px-4 py-2.5 text-sm font-medium text-lav-800 transition-colors hover:bg-lav-50"
                >
                  {editingOrder ? "Save Changes" : "Save Order"}
                </button>
                <button
                  type="submit"
                  onClick={() => setSaveAction("copy")}
                  className="rounded-xl bg-lav-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-lav-700"
                >
                  Save &amp; Copy Text
                </button>
                <button
                  type="submit"
                  onClick={() => setSaveAction("whatsapp")}
                  className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700"
                >
                  Save &amp; Send WhatsApp
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {isDetailsOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-lav-900/40 p-4 backdrop-blur-sm sm:p-6" onClick={() => setIsDetailsOpen(false)}>
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-3xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-lav-100 bg-white/80 px-6 py-4 backdrop-blur-md">
              <h2 className="text-xl font-bold text-lav-900">Order Details</h2>
              <button
                onClick={() => setIsDetailsOpen(false)}
                className="rounded-full p-2 text-lav-400 hover:bg-lav-100 hover:text-lav-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">

              {/* Header Info */}
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-2xl font-bold text-lav-900">{selectedOrder.customer_name}</h3>
                  {selectedOrder.customer_phone && <p className="text-lav-600">{selectedOrder.customer_phone}</p>}
                </div>
                <div className="text-right">
                  <span className={`inline-flex rounded-full px-3 py-1 text-sm font-medium ${getStatusColor(selectedOrder.status)}`}>
                    {selectedOrder.status}
                  </span>
                </div>
              </div>

              {/* Product Info */}
              <div className="rounded-2xl bg-lav-50 p-5 border border-lav-100">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-semibold text-lav-900 text-lg">{selectedOrder.product_name}</p>
                    <p className="text-lav-600 text-sm">
                      {selectedOrder.product_type} {selectedOrder.flavour && `• ${selectedOrder.flavour}`}
                      {selectedOrder.offer_name && ` • Offer: ${selectedOrder.offer_name}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-lav-900 text-lg">₹{selectedOrder.price.toFixed(2)}</p>
                    <p className="text-lav-600 text-sm">Qty: {selectedOrder.quantity}</p>
                  </div>
                </div>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-medium text-lav-500 uppercase tracking-wider">Order Date</p>
                  <p className="mt-1 font-medium text-lav-900">{new Date(selectedOrder.order_date).toLocaleDateString()}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-lav-500 uppercase tracking-wider">Delivery Date</p>
                  <p className="mt-1 font-medium text-lav-900">{selectedOrder.delivery_date ? new Date(selectedOrder.delivery_date).toLocaleDateString() : "Not set"}</p>
                </div>
              </div>

              <hr className="border-lav-100" />

              {/* Payment Info */}
              <div>
                <h4 className="text-sm font-semibold text-lav-900 mb-3">Payment Information</h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-lav-600">Payment Status:</span>
                    <span className="font-medium text-lav-900">{selectedOrder.payment_status}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-lav-600">Total Price:</span>
                    <span className="font-medium text-lav-900">₹{selectedOrder.price.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-lav-600">Advance Paid:</span>
                    <span className="font-medium text-lav-900">₹{(selectedOrder.advance_amount || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-lav-100">
                    <span className="font-semibold text-lav-900">Balance Due:</span>
                    <span className="font-bold text-red-600">
                      ₹{Math.max(0, selectedOrder.price - (selectedOrder.advance_amount || 0)).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Notes */}
              {selectedOrder.notes && (
                <>
                  <hr className="border-lav-100" />
                  <div>
                    <h4 className="text-sm font-semibold text-lav-900 mb-2">Notes</h4>
                    <p className="text-sm text-lav-700 whitespace-pre-wrap bg-yellow-50/50 p-3 rounded-xl border border-yellow-100/50">
                      {selectedOrder.notes}
                    </p>
                  </div>
                </>
              )}

            </div>

            <div className="border-t border-lav-100 bg-lav-50/50 px-6 py-4 flex flex-wrap justify-end gap-3 rounded-b-3xl">
              <button
                onClick={() => {
                  const digits = (selectedOrder.customer_phone || "").replace(/\D/g, "");
                  const phone = digits.length === 10 ? `91${digits}` : digits;
                  const adv = selectedOrder.advance_amount ?? 0;
                  const bal = Math.max(0, selectedOrder.price - adv);
                  const lines = [
                    `*Brio Delights — Order Summary*`,
                    `Customer: ${selectedOrder.customer_name}`,
                    `Item: ${selectedOrder.product_name}${selectedOrder.flavour ? ` (${selectedOrder.flavour})` : ""}`,
                    `Quantity: ${selectedOrder.quantity}`,
                    `Total: ₹${selectedOrder.price.toLocaleString("en-IN")}`,
                    adv > 0 ? `Advance Paid: ₹${adv.toLocaleString("en-IN")}` : null,
                    selectedOrder.payment_status !== "Paid" ? `Balance Due: ₹${bal.toLocaleString("en-IN")}` : `Payment: Paid`,
                    selectedOrder.delivery_date ? `Delivery: ${selectedOrder.delivery_date}` : null,
                  ].filter(Boolean).join("\n");
                  const url = phone
                    ? `https://wa.me/${phone}?text=${encodeURIComponent(lines)}`
                    : `https://wa.me/?text=${encodeURIComponent(lines)}`;
                  window.open(url, "_blank", "noopener,noreferrer");
                }}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700"
              >
                Send on WhatsApp
              </button>
              <button
                onClick={() => {
                  setIsDetailsOpen(false);
                  openForm(selectedOrder);
                }}
                className="rounded-xl px-5 py-2.5 text-sm font-medium text-lav-600 transition-colors hover:bg-lav-100 border border-lav-200 bg-white"
              >
                Edit Order
              </button>
              <button
                onClick={() => setIsDetailsOpen(false)}
                className="rounded-xl bg-lav-600 px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-lav-700 shadow-md shadow-lav-500/20"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {isDeleteOpen && orderToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-lav-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
              <AlertTriangle className="h-6 w-6 text-red-600" />
            </div>
            <div className="mt-4 text-center">
              <h3 className="text-lg font-bold text-gray-900">Delete Order?</h3>
              <p className="mt-2 text-sm text-gray-500">
                Are you sure you want to delete this order for <strong>{orderToDelete.customer_name}</strong>? This action cannot be undone.
              </p>
            </div>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setIsDeleteOpen(false)}
                className="flex-1 rounded-xl bg-gray-100 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 shadow-md shadow-red-500/20"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
