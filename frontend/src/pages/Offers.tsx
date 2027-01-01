import { useEffect, useState } from "react";
import { Tag, Plus, Pencil, Trash2, X, Gift, Percent } from "lucide-react";
import {
  Offer,
  OfferIn,
  Order,
  listOffers,
  addOffer,
  updateOffer,
  deleteOffer,
  listOrders,
} from "../api";

export default function Offers() {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Offer | null>(null);
  const [form, setForm] = useState<OfferIn>({
    name: "",
    offer_type: "percent",
    discount_value: 10,
    combo_price: 0,
    combo_cost: 0,
    applies_to: "all",
    start_date: "",
    end_date: "",
    is_active: true,
  });
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Offer | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [offersData, ordersData] = await Promise.all([
        listOffers(),
        listOrders().catch(() => [] as Order[]),
      ]);
      setOffers(offersData);
      setOrders(ordersData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load offers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: "",
      offer_type: "percent",
      discount_value: 10,
      combo_price: 0,
      combo_cost: 0,
      applies_to: "all",
      start_date: "",
      end_date: "",
      is_active: true,
    });
    setShowForm(true);
  };

  const openEdit = (o: Offer) => {
    setEditing(o);
    setForm({
      name: o.name,
      offer_type: o.offer_type,
      discount_value: o.discount_value,
      combo_price: o.combo_price,
      combo_cost: o.combo_cost,
      applies_to: o.applies_to,
      start_date: o.start_date || "",
      end_date: o.end_date || "",
      is_active: o.is_active,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: OfferIn = {
        ...form,
        start_date: form.start_date || null,
        end_date: form.end_date || null,
      };
      if (editing) {
        await updateOffer(editing.id, payload);
      } else {
        await addOffer(payload);
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save offer.");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (o: Offer) => {
    try {
      await updateOffer(o.id, {
        name: o.name,
        offer_type: o.offer_type,
        discount_value: o.discount_value,
        combo_price: o.combo_price,
        combo_cost: o.combo_cost,
        applies_to: o.applies_to,
        start_date: o.start_date,
        end_date: o.end_date,
        is_active: !o.is_active,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update offer.");
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteOffer(confirmDelete.id);
      setConfirmDelete(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete offer.");
      setConfirmDelete(null);
    }
  };

  const getOfferStats = (offer: Offer) => {
    const matched = orders.filter(
      (ord) => ord.offer_id === offer.id || (ord.offer_name && ord.offer_name === offer.name)
    );
    const sales = matched.reduce((acc, ord) => acc + ord.price, 0);
    const estCost =
      offer.offer_type === "combo" ? matched.length * offer.combo_cost : 0;
    return { count: matched.length, sales, profit: Math.max(0, sales - estCost) };
  };

  return (
    <div style={{ maxWidth: "64rem", margin: "0 auto" }} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: "2rem", color: "var(--ink)", margin: 0 }}>
            Offers &amp; Combos
          </h1>
          <p style={{ marginTop: "0.25rem", color: "var(--muted)", fontWeight: 600 }}>
            Manage Christmas, Diwali, Summer percentage discounts and Hamper/Combo boxes.
          </p>
        </div>
        <button type="button" onClick={openAdd} className="btn-purple inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white">
          <Plus size={16} /> New Offer
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card py-12 text-center text-sm font-semibold" style={{ color: "var(--muted)" }}>
          Loading offers…
        </div>
      ) : offers.length === 0 ? (
        <div className="card flex min-h-[260px] flex-col items-center justify-center text-center" style={{ border: "2px dashed var(--line)" }}>
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full" style={{ background: "var(--blush)", color: "var(--accent-ink)" }}>
            <Tag size={26} />
          </div>
          <h2 className="mb-1 text-lg font-bold" style={{ color: "var(--ink)" }}>No offers yet</h2>
          <p className="max-w-md text-sm" style={{ color: "var(--muted)" }}>
            Create a seasonal discount (e.g. Christmas 10% Off) or a Combo/Hamper Box offer.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {offers.map((o) => {
            const stats = getOfferStats(o);
            return (
              <div key={o.id} className="card flex flex-col justify-between gap-3 p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: "var(--blush)", color: "var(--accent-ink)" }}>
                        {o.offer_type === "combo" ? <Gift size={16} /> : <Percent size={16} />}
                      </span>
                      <div>
                        <h3 className="text-base font-bold" style={{ color: "var(--ink)" }}>{o.name}</h3>
                        <p className="text-xs" style={{ color: "var(--muted)" }}>
                          {o.offer_type === "percent"
                            ? `${o.discount_value}% off · ${o.applies_to}`
                            : o.offer_type === "flat"
                              ? `₹${o.discount_value} off · ${o.applies_to}`
                              : `Combo Box: ₹${o.combo_price} (Cost ₹${o.combo_cost})`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleActive(o)}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          o.is_active
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        {o.is_active ? "Active" : "Paused"}
                      </button>
                      <button type="button" onClick={() => openEdit(o)} aria-label={`Edit ${o.name}`} className="rounded-lg p-1.5 hover:bg-lav-100">
                        <Pencil size={15} />
                      </button>
                      <button type="button" onClick={() => setConfirmDelete(o)} aria-label={`Delete ${o.name}`} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                  {(o.start_date || o.end_date) && (
                    <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
                      Valid: {o.start_date || "Anytime"} → {o.end_date || "Ongoing"}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between border-t pt-3 text-xs" style={{ borderColor: "var(--line)" }}>
                  <span style={{ color: "var(--muted)" }}>Orders: <strong style={{ color: "var(--ink)" }}>{stats.count}</strong></span>
                  <span style={{ color: "var(--muted)" }}>Sales: <strong style={{ color: "var(--ink)" }}>₹{stats.sales.toLocaleString("en-IN")}</strong></span>
                  {o.offer_type === "combo" && (
                    <span style={{ color: "var(--muted)" }}>Profit: <strong style={{ color: "var(--accent-ink)" }}>₹{stats.profit.toLocaleString("en-IN")}</strong></span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleSubmit} className="card w-full max-w-md space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold" style={{ color: "var(--ink)" }}>
                {editing ? "Edit Offer" : "Create Offer"}
              </h2>
              <button type="button" onClick={() => setShowForm(false)} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <input
                required
                placeholder="Offer name * (e.g. Christmas Offer, Combo 1)"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
              />
              <select
                value={form.offer_type}
                onChange={(e) => setForm({ ...form, offer_type: e.target.value as OfferIn["offer_type"] })}
                className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm bg-white"
              >
                <option value="percent">Percentage Discount (%)</option>
                <option value="flat">Flat Discount (₹)</option>
                <option value="combo">Combo / Hamper Box (Custom Price &amp; Expense)</option>
              </select>

              {form.offer_type === "combo" ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>Selling Price (₹) *</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.combo_price}
                      onChange={(e) => setForm({ ...form, combo_price: Number(e.target.value) })}
                      className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>Making Expense (₹) *</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.combo_cost}
                      onChange={(e) => setForm({ ...form, combo_cost: Number(e.target.value) })}
                      className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>
                      {form.offer_type === "percent" ? "Discount (%)" : "Discount (₹)"}
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={form.discount_value}
                      onChange={(e) => setForm({ ...form, discount_value: Number(e.target.value) })}
                      className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>Applies To</label>
                    <select
                      value={form.applies_to.startsWith("Brownie") ? "Brownie" : form.applies_to}
                      onChange={(e) => setForm({ ...form, applies_to: e.target.value })}
                      className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm bg-white"
                    >
                      <option value="all">All Products</option>
                      <option value="Cake">Cake</option>
                      <option value="Bento Cake">Bento Cake</option>
                      <option value="Brownie">Brownie</option>
                    </select>
                  </div>
                </div>
              )}

              {form.offer_type !== "combo" && form.applies_to.startsWith("Brownie") && (
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>Which Brownie Menu?</label>
                  <select
                    value={form.applies_to === "Brownie" ? "" : form.applies_to.replace("Brownie: ", "")}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        applies_to: e.target.value ? `Brownie: ${e.target.value}` : "Brownie",
                      })
                    }
                    className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">All Brownies</option>
                    {[
                      "Classic Brownie",
                      "Triple Chocolate Brownie",
                      "Nuts Brownie",
                      "Blondie",
                      "Blondie with Milk Chocolate",
                      "Pista Brownie",
                      "Rosemilk Brownie",
                      "Assorted Brownie with Triple Chocolate Frosting",
                      "Brookie",
                      "Browndie",
                    ].map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>Start Date</label>
                  <input
                    type="date"
                    value={form.start_date || ""}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--muted)" }}>End Date</label>
                  <input
                    type="date"
                    value={form.end_date || ""}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="rounded-xl px-4 py-2 text-sm font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-purple rounded-xl px-4 py-2 text-sm font-semibold text-white">
                {saving ? "Saving…" : "Save Offer"}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="card w-full max-w-sm space-y-4 p-6">
            <h2 className="text-lg font-bold" style={{ color: "var(--ink)" }}>Delete Offer?</h2>
            <p className="text-sm" style={{ color: "var(--muted)" }}>
              Delete <strong>{confirmDelete.name}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDelete(null)} className="rounded-xl px-4 py-2 text-sm font-semibold">
                Cancel
              </button>
              <button type="button" onClick={handleDelete} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white">
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
