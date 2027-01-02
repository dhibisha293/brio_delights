import { useEffect, useState } from "react";
import { Shield, Plus, Pencil, Trash2, X, ArrowRight } from "lucide-react";
import {
  BakeryProfile,
  listAdminBakeries,
  createAdminBakery,
  updateAdminBakery,
  deleteAdminBakery,
  clearDataCaches,
} from "../api";

const ADMIN_CACHE_KEY = "brio_admin_bakeries_cache";

export default function Admin() {
  const [bakeries, setBakeries] = useState<BakeryProfile[]>(() => {
    try {
      const raw = localStorage.getItem(ADMIN_CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((b): b is BakeryProfile => Boolean(b && typeof b === "object" && b.id))
        : [];
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(bakeries.length === 0);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<BakeryProfile | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [bakeryName, setBakeryName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [vanillaPrice, setVanillaPrice] = useState("");
  const [vanillaCost, setVanillaCost] = useState("");
  const [chocolatePrice, setChocolatePrice] = useState("");
  const [chocolateCost, setChocolateCost] = useState("");
  const [csvOverrides, setCsvOverrides] = useState<{ cake_prices: Record<string, number>; cake_costs: Record<string, number> }>({
    cake_prices: {},
    cake_costs: {},
  });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (bakeries.length === 0) setLoading(true);
    setError(null);
    try {
      const data = await listAdminBakeries();
      const safe = Array.isArray(data)
        ? data.filter((b): b is BakeryProfile => Boolean(b && typeof b === "object" && b.id))
        : [];
      setBakeries(safe);
      try {
        localStorage.setItem(ADMIN_CACHE_KEY, JSON.stringify(safe));
      } catch {
        // ignore quota
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load bakeries.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setEmail("");
    setPassword("");
    setBakeryName("");
    setDisplayName("");
    setLogoUrl("");
    setIsAdmin(false);
    setVanillaPrice("");
    setVanillaCost("");
    setChocolatePrice("");
    setChocolateCost("");
    setShowForm(true);
  };

  const openEdit = (b: BakeryProfile) => {
    setEditing(b);
    setBakeryName(b.bakery_name);
    setDisplayName(b.display_name);
    setLogoUrl(b.logo_url || "");
    setIsAdmin(Boolean(b.is_admin));
    const cp = b.menu_overrides?.cake_prices || {};
    const cc = b.menu_overrides?.cake_costs || {};
    setVanillaPrice(cp.vanilla != null ? String(cp.vanilla) : "");
    setVanillaCost(cc.vanilla != null ? String(cc.vanilla) : "");
    setChocolatePrice(cp.chocolate != null ? String(cp.chocolate) : "");
    setChocolateCost(cc.chocolate != null ? String(cc.chocolate) : "");
    setShowForm(true);
  };

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setLogoUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const lines = reader.result.split(/\r?\n/).filter(Boolean);
      const cake_prices: Record<string, number> = {};
      const cake_costs: Record<string, number> = {};
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
        if (cols.length < 5) continue;
        const [cat, flavour, , priceStr, costStr] = cols;
        if (cat.toLowerCase() === "cake" && flavour) {
          const key = flavour.toLowerCase();
          const p = parseFloat(priceStr);
          const c = parseFloat(costStr);
          if (!Number.isNaN(p) && p >= 0) cake_prices[key] = p;
          if (!Number.isNaN(c) && c >= 0) cake_costs[key] = c;
        }
      }
      setCsvOverrides({ cake_prices, cake_costs });
    };
    reader.readAsText(file);
  };

  const openBakeryWorkspace = (b: BakeryProfile) => {
    localStorage.setItem("brio_admin_bakery_id", b.id);
    localStorage.setItem("brio_menu_overrides", JSON.stringify(b.menu_overrides || {}));
    localStorage.setItem(
      "brio_bakery_profile",
      JSON.stringify({
        user_id: b.id,
        display_name: b.display_name,
        bakery_name: b.bakery_name,
        logo_url: b.logo_url || "/logo.jpg",
        is_admin: true,
      })
    );
    clearDataCaches();
    document.title = `${b.bakery_name} · Bakery Manager`;
    if (b.logo_url) {
      const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (icon) icon.href = b.logo_url;
    }
    window.location.href = "/dashboard";
  };

  const handleDeleteBakery = async (b: BakeryProfile) => {
    if (!window.confirm(`Delete ${b.bakery_name}? This removes their login access.`)) return;
    try {
      await deleteAdminBakery(b.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete bakery.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const cake_prices: Record<string, number> = { ...csvOverrides.cake_prices };
    const cake_costs: Record<string, number> = { ...csvOverrides.cake_costs };
    if (vanillaPrice) cake_prices.vanilla = Number(vanillaPrice);
    if (vanillaCost) cake_costs.vanilla = Number(vanillaCost);
    if (chocolatePrice) cake_prices.chocolate = Number(chocolatePrice);
    if (chocolateCost) cake_costs.chocolate = Number(chocolateCost);

    const menu_overrides = { cake_prices, cake_costs };

    try {
      if (editing) {
        await updateAdminBakery(editing.id, {
          bakery_name: bakeryName,
          display_name: displayName,
          logo_url: logoUrl || null,
          is_admin: isAdmin,
          menu_overrides,
        });
      } else {
        await createAdminBakery({
          email,
          password,
          bakery_name: bakeryName,
          display_name: displayName,
          logo_url: logoUrl || null,
          is_admin: isAdmin,
          menu_overrides,
        });
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save bakery.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: "64rem", margin: "0 auto" }} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: "2rem", color: "var(--ink)", margin: 0 }}>
            Admin Panel
          </h1>
          <p style={{ marginTop: "0.25rem", color: "var(--muted)", fontWeight: 600 }}>
            Create bakery accounts with custom logos, prices, and expenses.
          </p>
        </div>
        <button type="button" onClick={openAdd} className="btn-purple inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white">
          <Plus size={16} /> Add Bakery Account
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card py-12 text-center text-sm font-semibold" style={{ color: "var(--muted)" }}>
          Loading bakeries…
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {bakeries.map((b) => (
            <div key={b.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={b.logo_url || "/logo.jpg"}
                  alt={b.bakery_name || "Bakery"}
                  onError={(e) => {
                    e.currentTarget.src = "/logo.jpg";
                  }}
                  className="h-12 w-12 shrink-0 rounded-full object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-bold" style={{ color: "var(--ink)" }}>
                    <span className="truncate">{b.bakery_name}</span>
                    {b.is_admin && <Shield size={14} className="shrink-0 text-lav-600" />}
                  </div>
                  <div className="text-xs truncate" style={{ color: "var(--muted)" }}>
                    Owner: {b.display_name}
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs" style={{ color: "var(--muted)" }}>
                    <span>Orders: <strong style={{ color: "var(--ink)" }}>{b.orders_count ?? 0}</strong></span>
                    <span>Sales: <strong style={{ color: "var(--ink)" }}>₹{Number(b.total_sales ?? 0).toLocaleString("en-IN")}</strong></span>
                    <span>Expenses: <strong style={{ color: "var(--ink)" }}>₹{Number(b.total_expenses ?? 0).toLocaleString("en-IN")}</strong></span>
                    <span>Profit: <strong style={{ color: "var(--accent-ink)" }}>₹{Number(b.profit ?? 0).toLocaleString("en-IN")}</strong></span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-end gap-1.5 shrink-0 sm:justify-start">
                <button
                  type="button"
                  onClick={() => openBakeryWorkspace(b)}
                  className="inline-flex items-center gap-1 rounded-lg bg-lav-100 px-2.5 py-1.5 text-xs font-bold text-lav-800 hover:bg-lav-200"
                >
                  Open <ArrowRight size={13} />
                </button>
                <button type="button" onClick={() => openEdit(b)} aria-label={`Edit ${b.bakery_name}`} className="rounded-lg p-2 hover:bg-lav-100">
                  <Pencil size={16} />
                </button>
                {!b.is_admin && (
                  <button type="button" onClick={() => handleDeleteBakery(b)} aria-label={`Delete ${b.bakery_name}`} className="rounded-lg p-2 text-red-600 hover:bg-red-50">
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleSubmit} className="card w-full max-w-md space-y-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold" style={{ color: "var(--ink)" }}>
                {editing ? `Edit ${editing.bakery_name}` : "Create Bakery Account"}
              </h2>
              <button type="button" onClick={() => setShowForm(false)} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>

            {!editing && (
              <div className="space-y-3">
                <input
                  type="text"
                  required
                  placeholder="Login Username or Email *"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={4}
                  placeholder="Login Password * (min 4 chars)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
                />
              </div>
            )}

            <div className="space-y-3">
              <input
                required
                placeholder="Bakery Name *"
                value={bakeryName}
                onChange={(e) => setBakeryName(e.target.value)}
                className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Owner / Display Name *"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
              />
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>
                  Bakery Logo (Upload Image)
                </label>
                <input type="file" accept="image/*" onChange={handleLogoFile} className="text-xs" />
                {logoUrl && <img src={logoUrl} alt="Preview" className="mt-2 h-12 w-12 rounded-full object-cover" />}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>
                  Upload Menu Pricing CSV (Optional — same format as brio_menu_pricing.csv)
                </label>
                <input type="file" accept=".csv" onChange={handleCsvFile} className="text-xs" />
                {Object.keys(csvOverrides.cake_prices).length > 0 && (
                  <p className="mt-1 text-xs font-semibold text-emerald-600">
                    Loaded {Object.keys(csvOverrides.cake_prices).length} cake prices from CSV
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="Vanilla 1/2 KG Price (₹)"
                  value={vanillaPrice}
                  onChange={(e) => setVanillaPrice(e.target.value)}
                  className="rounded-xl border border-lav-200 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  placeholder="Vanilla 1/2 KG Cost (₹)"
                  value={vanillaCost}
                  onChange={(e) => setVanillaCost(e.target.value)}
                  className="rounded-xl border border-lav-200 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  placeholder="Chocolate 1/2 KG Price (₹)"
                  value={chocolatePrice}
                  onChange={(e) => setChocolatePrice(e.target.value)}
                  className="rounded-xl border border-lav-200 px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  placeholder="Chocolate 1/2 KG Cost (₹)"
                  value={chocolateCost}
                  onChange={(e) => setChocolateCost(e.target.value)}
                  className="rounded-xl border border-lav-200 px-3 py-2 text-xs"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold" style={{ color: "var(--ink)" }}>
                <input type="checkbox" checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)} />
                Admin privileges
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="rounded-xl px-4 py-2 text-sm font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-purple rounded-xl px-4 py-2 text-sm font-semibold text-white">
                {saving ? "Saving…" : "Save Bakery"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
