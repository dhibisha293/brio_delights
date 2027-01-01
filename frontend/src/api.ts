const rawApiUrl = (import.meta.env.VITE_API_URL || "/api").trim();
const API_URL = rawApiUrl.replace(/\/+$/, "");

export type User = {
  id: string;
  email: string;
  display_name: string;
  bakery_name: string;
};

export type AuthResponse = {
  access_token: string;
  user: User;
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  // 45s timeout to comfortably allow free hosting (e.g. Render) spin-up on cold starts
  const timer = window.setTimeout(() => controller.abort(), 45000);
  const token = localStorage.getItem("brio_token");
  const adminBakeryId = localStorage.getItem("brio_admin_bakery_id");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  let response: Response;
  try {
    response = await fetch(`${API_URL}${normalizedPath}`, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(adminBakeryId ? { "X-Bakery-Id": adminBakeryId } : {}),
        ...(options.headers || {}),
      },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error(
        "The server took too long to respond. If your backend is hosted on a free Render tier, it may be waking up from sleep (cold start) — please wait a moment and try again."
      );
    }
    throw new Error("Could not reach the server. Is the API running?");
  } finally {
    window.clearTimeout(timer);
  }

  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && !normalizedPath.startsWith("/auth/")) {
    // Session missing or no longer valid: sign out and go to the login screen.
    localStorage.removeItem("brio_token");
    localStorage.removeItem("brio_admin_bakery_id");
    if (!window.location.pathname.startsWith("/login")) {
      window.location.replace("/login");
    }
  }
  if (!response.ok) {
    const detail = typeof data.detail === "string" ? data.detail : "Something went wrong.";
    throw new Error(detail);
  }
  return data as T;
}



export type PantryItem = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  cost: number;
  purchased_at: string;
};

export type RecipeStep = {
  step_number: number;
  instruction: string;
  image_url?: string | null;
};

export type RecipeIngredient = {
  id?: string;
  ingredient_id?: string | null;
  name: string;
  quantity: number;
  unit: string;
  matched_pantry_id?: string | null;
  estimated_cost?: number | null;
};

export type Recipe = {
  id: string;
  name: string;
  category: string;
  image_url: string | null;
  description: string | null;
  yield_text: string | null;
  oven_temp_c: number | null;
  baking_duration_min: number | null;
  oven_mode: string | null;
  selling_price: number | null;
  notes: string | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  estimated_cost: number | null;
  created_at: string;
  updated_at: string;
};

export type RecipePayload = {
  name: string;
  category: string;
  image_url: string | null;
  description: string | null;
  yield_text: string | null;
  oven_temp_c: number | null;
  baking_duration_min: number | null;
  oven_mode: string | null;
  selling_price: number | null;
  notes: string | null;
  ingredients: Array<{
    name: string;
    ingredient_id?: string | null;
    quantity: number;
    unit: string;
  }>;
  steps: RecipeStep[];
};

export type PantryPriceInfo = {
  id: string | null;
  name: string;
  unit: string;
  unit_cost: number;
};

export function listPantry() {
  return request<PantryItem[]>("/pantry");
}

export function addPantry(body: Omit<PantryItem, "id">) {
  return request<PantryItem>("/pantry", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deletePantry(id: string) {
  return request<{ ok: boolean }>(`/pantry/${id}`, { method: "DELETE" });
}

export function getPantryPrices() {
  return request<PantryPriceInfo[]>("/pantry-prices");
}

export function listRecipes() {
  return request<Recipe[]>("/recipes");
}

export function getRecipe(id: string) {
  return request<Recipe>(`/recipes/${id}`);
}

export function addRecipe(body: RecipePayload) {
  return request<Recipe>("/recipes", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateRecipe(id: string, body: RecipePayload) {
  return request<Recipe>(`/recipes/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteRecipe(id: string) {
  return request<{ ok: boolean }>(`/recipes/${id}`, { method: "DELETE" });
}

export function listRecipeIngredients(recipeId: string) {
  return request<RecipeIngredient[]>(`/recipes/${recipeId}/ingredients`);
}

export function addRecipeIngredient(recipeId: string, body: { name: string; ingredient_id?: string | null; quantity: number; unit: string }) {
  return request<RecipeIngredient>(`/recipes/${recipeId}/ingredients`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateRecipeIngredient(recipeId: string, ingredientId: string, body: { name: string; ingredient_id?: string | null; quantity: number; unit: string }) {
  return request<RecipeIngredient>(`/recipes/${recipeId}/ingredients/${ingredientId}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteRecipeIngredient(recipeId: string, ingredientId: string) {
  return request<{ ok: boolean }>(`/recipes/${recipeId}/ingredients/${ingredientId}`, { method: "DELETE" });
}

// -----------------------------------------------------------------------------
// NEW PANTRY MODULE
// -----------------------------------------------------------------------------

export type Ingredient = {
  id: string;
  name: string;
  category: string;
  unit: string;
  minimum_stock: number;
  notes: string | null;
  created_at: string;
  current_stock: number;
  has_unknown_stock: boolean;
};

export type IngredientPurchase = {
  id: string;
  ingredient_id: string;
  shop_name: string | null;
  purchase_date: string | null;
  quantity: number | null;
  remaining_quantity: number | null;
  price: number | null;
  expiry_date: string | null;
  notes: string | null;
  created_at: string;
  is_opening_stock?: boolean;
};

export function listIngredients() {
  return request<Ingredient[]>("/ingredients");
}

export function addIngredient(body: Omit<Ingredient, "id" | "created_at" | "current_stock">) {
  return request<Ingredient>("/ingredients", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateIngredient(id: string, body: Omit<Ingredient, "id" | "created_at" | "current_stock">) {
  return request<Ingredient>(`/ingredients/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteIngredient(id: string) {
  return request<{ ok: boolean }>(`/ingredients/${id}`, { method: "DELETE" });
}

export function listPurchases(ingredientId: string) {
  return request<IngredientPurchase[]>(`/ingredients/${ingredientId}/purchases`);
}

export function addPurchase(ingredientId: string, body: Omit<IngredientPurchase, "id" | "ingredient_id" | "remaining_quantity" | "created_at">) {
  return request<IngredientPurchase>(`/ingredients/${ingredientId}/purchases`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updatePurchase(ingredientId: string, purchaseId: string, body: Omit<IngredientPurchase, "id" | "ingredient_id" | "remaining_quantity" | "created_at">) {
  return request<IngredientPurchase>(`/ingredients/${ingredientId}/purchases/${purchaseId}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function consumeIngredient(ingredientId: string, quantity: number) {
  return request<{ ok: boolean }>(`/ingredients/${ingredientId}/consume`, {
    method: "POST",
    body: JSON.stringify({ quantity }),
  });
}

// -----------------------------------------------------------------------------
// ORDERS MODULE
// -----------------------------------------------------------------------------

export type Order = {
  id: string;
  customer_name: string;
  customer_phone: string | null;
  product_type: string;
  product_name: string;
  flavour: string | null;
  quantity: string;
  price: number;
  order_date: string;
  delivery_date: string | null;
  delivery_time?: string | null;
  status: string;
  payment_status: string;
  advance_amount: number | null;
  shop_name?: string | null;
  offer_id?: string | null;
  offer_name?: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

/** Device cache key for the bakery being viewed, so one bakery's data never shows for another. */
export function bakeryCacheKey(base: string): string {
  let id = localStorage.getItem("brio_admin_bakery_id") || "";
  if (!id) {
    try {
      id = JSON.parse(localStorage.getItem("brio_bakery_profile") || "{}").user_id || "";
    } catch {
      id = "";
    }
  }
  return `${base}:${id || "me"}`;
}

/** Remove every bakery's saved dashboard and order lists from this device (login/logout). */
export function clearDataCaches(): void {
  const prefixes = ["brio_dashboard_cache_v1", "brio_orders_cache_v1"];
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && prefixes.some((p) => k === p || k.startsWith(`${p}:`))) localStorage.removeItem(k);
  }
}

/** "₹60,630" / "₹1,234.50": Indian digit grouping, decimals only when needed. */
export function formatINR(n: number): string {
  return `₹${(Number.isFinite(n) ? n : 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

/** Title of the expense the Orders page records for an order's making cost. */
export function orderExpenseTitle(o: { product_name: string; flavour?: string | null; quantity: string }): string {
  const parts = [o.flavour, o.quantity].filter(Boolean).join(" · ");
  return `Order: ${o.product_name}${parts ? ` (${parts})` : ""}`;
}

/** Orders that still need work (legacy "Pending" kept for old rows). */
export function isOpenOrder(o: Pick<Order, "status">): boolean {
  return o.status === "Order Confirmed" || o.status === "Pending";
}

/** Whether an order's price counts as revenue: not cancelled, and not an unpaid legacy pending order. */
export function countsAsSale(o: Pick<Order, "status" | "payment_status">): boolean {
  if (o.status === "Cancelled") return false;
  if (o.status === "Pending" && o.payment_status === "Not Paid") return false;
  return true;
}

export function listOrders() {
  return request<Order[]>("/orders");
}

export function addOrder(body: Omit<Order, "id" | "created_at" | "updated_at">) {
  return request<Order>("/orders", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateOrder(id: string, body: Omit<Order, "id" | "created_at" | "updated_at">) {
  return request<Order>(`/orders/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteOrder(id: string) {
  return request<{ ok: boolean }>(`/orders/${id}`, { method: "DELETE" });
}

// -----------------------------------------------------------------------------
// AI MODULE
// -----------------------------------------------------------------------------

export function askAI(message: string) {
  return request<{ response: string }>("/ai/chat", {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}


// -----------------------------------------------------------------------------
// CUSTOMERS MODULE
// -----------------------------------------------------------------------------

export type Customer = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  source?: "saved" | "order";
  order_count?: number;
  total_spent?: number;
  last_order_date?: string | null;
};

export type CustomerIn = {
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
};

export function listCustomers(q?: string) {
  const qs = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  return request<Customer[]>(`/customers${qs}`);
}

export function addCustomer(body: CustomerIn) {
  return request<Customer>("/customers", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateCustomer(id: string, body: CustomerIn) {
  return request<Customer>(`/customers/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteCustomer(id: string) {
  return request<{ ok: boolean }>(`/customers/${id}`, { method: "DELETE" });
}

export function getCustomerOrders(id: string) {
  return request<Order[]>(`/customers/${id}/orders`);
}

// -----------------------------------------------------------------------------
// EXPENSES MODULE
// -----------------------------------------------------------------------------

export type Expense = {
  id: string;
  title: string;
  category: string;
  amount: number;
  expense_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type ExpenseIn = {
  title: string;
  category: string;
  amount: number;
  expense_date: string;
  notes?: string | null;
};

export function listExpenses(params?: { category?: string; start_date?: string; end_date?: string }) {
  const sp = new URLSearchParams();
  if (params?.category && params.category !== "All") sp.set("category", params.category);
  if (params?.start_date) sp.set("start_date", params.start_date);
  if (params?.end_date) sp.set("end_date", params.end_date);
  const qs = sp.toString() ? `?${sp.toString()}` : "";
  return request<Expense[]>(`/expenses${qs}`);
}

export function addExpense(body: ExpenseIn) {
  return request<Expense>("/expenses", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateExpense(id: string, body: ExpenseIn) {
  return request<Expense>(`/expenses/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteExpense(id: string) {
  return request<{ ok: boolean }>(`/expenses/${id}`, { method: "DELETE" });
}

// -----------------------------------------------------------------------------
// SETTINGS MODULE
// -----------------------------------------------------------------------------

export type BusinessSettings = {
  id: string;
  display_name: string;
  bakery_name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gst_number: string | null;
  tax_rate: number;
  currency: string;
  invoice_prefix: string;
  theme_preference: string;
  notifications_enabled: boolean;
};

export type BusinessSettingsIn = Omit<BusinessSettings, "id">;

export function getSettings() {
  return request<BusinessSettings>("/settings");
}

export function updateSettings(body: BusinessSettingsIn) {
  return request<BusinessSettings>("/settings", {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function getVapidPublicKey() {
  return request<{ public_key: string }>("/push/vapid-public-key");
}

export function subscribePush(body: { endpoint: string; p256dh: string; auth: string }) {
  return request<{ ok: boolean }>("/push/subscribe", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

// -----------------------------------------------------------------------------
// OFFERS MODULE
// -----------------------------------------------------------------------------

export type Offer = {
  id: string;
  name: string;
  offer_type: "percent" | "flat" | "combo";
  discount_value: number;
  combo_price: number;
  combo_cost: number;
  applies_to: string;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type OfferIn = {
  name: string;
  offer_type: "percent" | "flat" | "combo";
  discount_value: number;
  combo_price: number;
  combo_cost: number;
  applies_to: string;
  start_date?: string | null;
  end_date?: string | null;
  is_active: boolean;
};

export function listOffers() {
  return request<Offer[]>("/offers");
}

export function addOffer(body: OfferIn) {
  return request<Offer>("/offers", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateOffer(id: string, body: OfferIn) {
  return request<Offer>(`/offers/${id}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteOffer(id: string) {
  return request<{ ok: boolean }>(`/offers/${id}`, { method: "DELETE" });
}

export function formatDateDDMMYYYY(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  const clean = dateStr.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return clean;
}

export type DashboardSummary = {
  orders: Order[];
  pantry: PantryItem[];
  expenses: Expense[];
  offers: Offer[];
  ingredients: Ingredient[];
};

export function getDashboardSummary() {
  return request<DashboardSummary>("/dashboard-summary");
}

// -----------------------------------------------------------------------------
// AUTH & ADMIN MODULE
// -----------------------------------------------------------------------------

export type AuthSession = {
  access_token: string;
  user_id: string;
  email: string;
  display_name: string;
  bakery_name: string;
  logo_url?: string | null;
  is_admin: boolean;
  menu_overrides: {
    cake_prices?: Record<string, number>;
    cake_costs?: Record<string, number>;
  };
};

export type BakeryProfile = {
  id: string;
  display_name: string;
  bakery_name: string;
  logo_url?: string | null;
  is_admin: boolean;
  menu_overrides?: {
    cake_prices?: Record<string, number>;
    cake_costs?: Record<string, number>;
  };
  orders_count?: number;
  total_sales?: number;
  total_expenses?: number;
  profit?: number;
  created_at?: string;
};

export function loginUser(email: string, password: string) {
  return request<AuthSession>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function listAdminBakeries() {
  return request<BakeryProfile[]>("/admin/bakeries");
}

export function createAdminBakery(body: {
  email: string;
  password: string;
  display_name: string;
  bakery_name: string;
  logo_url?: string | null;
  is_admin?: boolean;
  menu_overrides?: Record<string, unknown>;
}) {
  return request<BakeryProfile>("/admin/bakeries", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateAdminBakery(
  userId: string,
  body: {
    display_name: string;
    bakery_name: string;
    logo_url?: string | null;
    is_admin?: boolean;
    menu_overrides?: Record<string, unknown>;
  }
) {
  return request<BakeryProfile>(`/admin/bakeries/${userId}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteAdminBakery(userId: string) {
  return request<{ ok: boolean }>(`/admin/bakeries/${userId}`, {
    method: "DELETE",
  });
}
