import { useEffect, useState } from "react";
import { Users, Plus, Search, Pencil, Trash2, ShoppingBag, X, Phone, Mail, MapPin } from "lucide-react";
import {
  Customer,
  CustomerIn,
  Order,
  listCustomers,
  addCustomer,
  updateCustomer,
  deleteCustomer,
  getCustomerOrders, formatDateDDMMYYYY } from "../api";

const PHONE_REGEX = /^[+\d\s\-()]+$/;

function validatePhone(phone: string): string | null {
  const cleaned = phone.trim();
  const digits = cleaned.replace(/\D/g, "");
  if (!cleaned) return "Phone number is required.";
  if (!PHONE_REGEX.test(cleaned) || digits.length < 7 || digits.length > 15) {
    return "Enter a valid phone number (7–15 digits).";
  }
  return null;
}

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState<CustomerIn>({ name: "", phone: "", email: "", address: "", notes: "" });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState<Customer | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Customer | null>(null);

  const load = async (q?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await listCustomers(q);
      setCustomers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load customers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => load(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  const openAdd = () => {
    setEditing(null);
    setForm({ name: "", phone: "", email: "", address: "", notes: "" });
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      name: c.name,
      phone: c.phone,
      email: c.email || "",
      address: c.address || "",
      notes: c.notes || "",
    });
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError("Customer name is required.");
      return;
    }
    const phoneErr = validatePhone(form.phone);
    if (phoneErr) {
      setFormError(phoneErr);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editing && editing.source !== "order") {
        await updateCustomer(editing.id, form);
      } else {
        await addCustomer(form);
      }
      setShowForm(false);
      await load(search);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save customer.");
    } finally {
      setSaving(false);
    }
  };

  const handleSelect = async (c: Customer) => {
    setSelected(c);
    setOrdersLoading(true);
    try {
      const data = await getCustomerOrders(c.id);
      setOrders(data);
    } catch {
      setOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteCustomer(confirmDelete.id);
      if (selected?.id === confirmDelete.id) setSelected(null);
      setConfirmDelete(null);
      await load(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete customer.");
      setConfirmDelete(null);
    }
  };

  return (
    <div style={{ maxWidth: "64rem", margin: "0 auto" }} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: "2rem", color: "var(--ink)", margin: 0 }}>
            Customers
          </h1>
          <p style={{ marginTop: "0.25rem", color: "var(--muted)", fontWeight: 600 }}>
            Manage your bakery&apos;s customer directory and order history.
          </p>
        </div>
        <button type="button" onClick={openAdd} className="btn-purple inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white">
          <Plus size={16} /> Add Customer
        </button>
      </div>

      <div className="relative">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lav-500" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, phone, or email..."
          aria-label="Search customers"
          className="w-full rounded-xl border border-lav-200 bg-white/80 py-2.5 pl-10 pr-4 text-sm text-lav-950 outline-none focus:border-lav-500 dark:border-lav-800 dark:bg-lav-950/60 dark:text-lav-50"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card py-12 text-center text-sm font-semibold" style={{ color: "var(--muted)" }}>
          Loading customers…
        </div>
      ) : customers.length === 0 ? (
        <div className="card flex min-h-[280px] flex-col items-center justify-center text-center" style={{ border: "2px dashed var(--line)" }}>
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full" style={{ background: "var(--blush)", color: "var(--accent-ink)" }}>
            <Users size={26} />
          </div>
          <h2 className="mb-1 text-lg font-bold" style={{ color: "var(--ink)" }}>No customers found</h2>
          <p className="max-w-md text-sm" style={{ color: "var(--muted)" }}>
            {search ? "Try a different search term." : "Add your first customer to track contact details and order history."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {customers.map((c) => (
            <div key={c.id} className="card flex flex-col justify-between gap-3 p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelect(c)}
                      className="text-left text-base font-bold hover:underline"
                      style={{ color: "var(--ink)" }}
                    >
                      {c.name}
                    </button>
                    {c.source === "order" && (
                      <span className="rounded-full bg-lav-100 px-2 py-0.5 text-[11px] font-semibold text-lav-700">
                        From Orders
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      aria-label={c.source === "order" ? `Save ${c.name}` : `Edit ${c.name}`}
                      title={c.source === "order" ? "Save to directory" : "Edit customer"}
                      className="rounded-lg p-1.5 hover:bg-lav-100 dark:hover:bg-lav-900/40"
                    >
                      <Pencil size={15} />
                    </button>
                    {c.source !== "order" && (
                      <button type="button" onClick={() => setConfirmDelete(c)} aria-label={`Delete ${c.name}`} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-2 space-y-1 text-xs" style={{ color: "var(--muted)" }}>
                  <div className="flex items-center gap-1.5"><Phone size={13} /> {c.phone || "No phone"}</div>
                  {c.email && <div className="flex items-center gap-1.5"><Mail size={13} /> {c.email}</div>}
                  {c.address && <div className="flex items-center gap-1.5"><MapPin size={13} /> {c.address}</div>}
                  {(c.order_count ?? 0) > 0 && (
                    <div className="pt-1 font-semibold" style={{ color: "var(--ink)" }}>
                      {c.order_count} {c.order_count === 1 ? "order" : "orders"} · ₹{(c.total_spent ?? 0).toLocaleString("en-IN")}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSelect(c)}
                className="inline-flex items-center gap-1.5 self-start text-xs font-semibold hover:underline"
                style={{ color: "var(--accent-ink)" }}
              >
                <ShoppingBag size={13} /> View order history
              </button>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div className="card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold" style={{ color: "var(--ink)" }}>
              {selected.name} — Order History
            </h2>
            <button type="button" onClick={() => setSelected(null)} aria-label="Close details" className="rounded-lg p-1">
              <X size={18} />
            </button>
          </div>
          {selected.notes && <p className="text-xs" style={{ color: "var(--muted)" }}>Notes: {selected.notes}</p>}
          {ordersLoading ? (
            <p className="text-sm" style={{ color: "var(--muted)" }}>Loading orders…</p>
          ) : orders.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--muted)" }}>No matching orders found for this customer.</p>
          ) : (
            <div className="divide-y divide-lav-100 dark:divide-lav-800">
              {orders.map((o) => (
                <div key={o.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <span className="font-semibold" style={{ color: "var(--ink)" }}>{o.product_name}</span>
                    <span className="ml-2 text-xs" style={{ color: "var(--muted)" }}>{formatDateDDMMYYYY(o.order_date)} · {o.quantity}</span>
                  </div>
                  <div className="font-semibold" style={{ color: "var(--ink)" }}>₹{o.price.toLocaleString("en-IN")}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleSubmit} className="card w-full max-w-md space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold" style={{ color: "var(--ink)" }}>
                {editing ? "Edit Customer" : "Add Customer"}
              </h2>
              <button type="button" onClick={() => setShowForm(false)} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>
            {formError && <p className="text-xs font-semibold text-red-600">{formError}</p>}
            <div className="space-y-3">
              <input
                required
                placeholder="Full name *"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm dark:border-lav-800 dark:bg-lav-950"
              />
              <input
                required
                placeholder="Phone number * (e.g. +91 98765 43210)"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm dark:border-lav-800 dark:bg-lav-950"
              />
              <input
                type="email"
                placeholder="Email (optional)"
                value={form.email || ""}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm dark:border-lav-800 dark:bg-lav-950"
              />
              <input
                placeholder="Address (optional)"
                value={form.address || ""}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm dark:border-lav-800 dark:bg-lav-950"
              />
              <textarea
                placeholder="Notes / preferences (optional)"
                value={form.notes || ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                rows={2}
                className="w-full rounded-xl border border-lav-200 px-3 py-2 text-sm dark:border-lav-800 dark:bg-lav-950"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="rounded-xl px-4 py-2 text-sm font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-purple rounded-xl px-4 py-2 text-sm font-semibold text-white">
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="card w-full max-w-sm space-y-4 p-6">
            <h2 className="text-lg font-bold" style={{ color: "var(--ink)" }}>Delete Customer?</h2>
            <p className="text-sm" style={{ color: "var(--muted)" }}>
              Are you sure you want to delete <strong>{confirmDelete.name}</strong>? This cannot be undone.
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
