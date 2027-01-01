import { useEffect, useMemo, useState } from "react";
import { Receipt, Plus, Pencil, Trash2, X } from "lucide-react";
import {
  Expense,
  ExpenseIn,
  listExpenses,
  addExpense,
  updateExpense,
  deleteExpense,
  formatDateDDMMYYYY,
} from "../api";

const CATEGORIES = ["Ingredients", "Packaging", "Utilities", "Rent", "Equipment", "Delivery", "Marketing", "Other"];

export default function Expenses() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState<ExpenseIn>({
    title: "",
    category: "Ingredients",
    amount: 0,
    expense_date: new Date().toISOString().slice(0, 10),
    notes: "",
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Expense | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listExpenses({
        category: categoryFilter,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
      });
      setExpenses(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load expenses.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [categoryFilter, startDate, endDate]);

  const todayKey = new Date().toISOString().slice(0, 10);
  const monthKey = todayKey.slice(0, 7);

  const summary = useMemo(() => {
    let daily = 0;
    let monthly = 0;
    let total = 0;
    const byCategory: Record<string, number> = {};
    for (const e of expenses) {
      total += e.amount;
      if (e.expense_date === todayKey) daily += e.amount;
      if (e.expense_date.startsWith(monthKey)) monthly += e.amount;
      byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
    }
    return { daily, monthly, total, byCategory };
  }, [expenses, todayKey, monthKey]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      title: "",
      category: "Ingredients",
      amount: 0,
      expense_date: todayKey,
      notes: "",
    });
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (e: Expense) => {
    setEditing(e);
    setForm({
      title: e.title,
      category: e.category,
      amount: e.amount,
      expense_date: e.expense_date,
      notes: e.notes || "",
    });
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form.title.trim()) {
      setFormError("Expense title is required.");
      return;
    }
    if (form.amount < 0 || Number.isNaN(form.amount)) {
      setFormError("Amount must be 0 or greater.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await updateExpense(editing.id, form);
      } else {
        await addExpense(form);
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save expense.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteExpense(confirmDelete.id);
      setConfirmDelete(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete expense.");
      setConfirmDelete(null);
    }
  };

  return (
    <div style={{ maxWidth: "64rem", margin: "0 auto" }} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: "2rem", color: "var(--ink)", margin: 0 }}>
            Expenses
          </h1>
          <p style={{ marginTop: "0.25rem", color: "var(--muted)", fontWeight: 600 }}>
            Track daily &amp; monthly bakery expenses by category.
          </p>
        </div>
        <button type="button" onClick={openAdd} className="btn-purple inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white">
          <Plus size={16} /> Add Expense
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4">
          <div className="text-xs font-semibold" style={{ color: "var(--muted)" }}>Today</div>
          <div className="mt-1 text-2xl font-bold" style={{ color: "var(--ink)" }}>₹{summary.daily.toLocaleString("en-IN")}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold" style={{ color: "var(--muted)" }}>This Month</div>
          <div className="mt-1 text-2xl font-bold" style={{ color: "var(--ink)" }}>₹{summary.monthly.toLocaleString("en-IN")}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold" style={{ color: "var(--muted)" }}>Filtered Total</div>
          <div className="mt-1 text-2xl font-bold" style={{ color: "var(--accent-ink)" }}>₹{summary.total.toLocaleString("en-IN")}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <select
          aria-label="Filter by category"
          name="categoryFilter"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
          className="rounded-xl border px-3 py-2 text-sm"
        >
          <option value="All">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs font-semibold" style={{ color: "var(--muted)" }}>
          From
          <input
            type="date"
            name="startDate"
            aria-label="Start date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
            className="rounded-xl border px-3 py-2 text-sm font-normal"
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold" style={{ color: "var(--muted)" }}>
          To
          <input
            type="date"
            name="endDate"
            aria-label="End date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
            className="rounded-xl border px-3 py-2 text-sm font-normal"
          />
        </label>
        {(categoryFilter !== "All" || startDate || endDate) && (
          <button
            type="button"
            onClick={() => {
              setCategoryFilter("All");
              setStartDate("");
              setEndDate("");
            }}
            className="text-xs font-semibold hover:underline"
            style={{ color: "var(--accent-ink)" }}
          >
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card py-12 text-center text-sm font-semibold" style={{ color: "var(--muted)" }}>
          Loading expenses…
        </div>
      ) : expenses.length === 0 ? (
        <div className="card flex min-h-[260px] flex-col items-center justify-center text-center" style={{ border: "2px dashed var(--line)" }}>
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full" style={{ background: "var(--blush)", color: "var(--accent-ink)" }}>
            <Receipt size={26} />
          </div>
          <h2 className="mb-1 text-lg font-bold" style={{ color: "var(--ink)" }}>No expenses recorded</h2>
          <p className="max-w-md text-sm" style={{ color: "var(--muted)" }}>
            Add an expense to start tracking your bakery&apos;s operating costs.
          </p>
        </div>
      ) : (
        <div className="card divide-y divide-lav-100 p-2 dark:divide-lav-800">
          {expenses.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div>
                <div className="font-bold" style={{ color: "var(--ink)" }}>{e.title}</div>
                <div className="text-xs" style={{ color: "var(--muted)" }}>
                  {e.category} · {formatDateDDMMYYYY(e.expense_date)}{e.notes ? ` · ${e.notes}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-bold" style={{ color: "var(--ink)" }}>₹{e.amount.toLocaleString("en-IN")}</span>
                <button type="button" onClick={() => openEdit(e)} aria-label={`Edit ${e.title}`} className="rounded-lg p-1.5 hover:bg-lav-100 dark:hover:bg-lav-900/40">
                  <Pencil size={15} />
                </button>
                <button type="button" onClick={() => setConfirmDelete(e)} aria-label={`Delete ${e.title}`} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleSubmit} className="card w-full max-w-md space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold" style={{ color: "var(--ink)" }}>
                {editing ? "Edit Expense" : "Add Expense"}
              </h2>
              <button type="button" onClick={() => setShowForm(false)} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>
            {formError && <p className="text-xs font-semibold text-red-600">{formError}</p>}
            <div className="space-y-3">
              <input
                required
                name="title"
                aria-label="Expense title"
                placeholder="Expense title *"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
              <select
                name="category"
                aria-label="Category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                className="w-full rounded-xl border px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                name="amount"
                aria-label="Amount in rupees"
                placeholder="Amount (₹) *"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
              <label className="block text-xs font-semibold" style={{ color: "var(--muted)" }}>
                Expense date *
                <input
                  type="date"
                  required
                  name="expense_date"
                  value={form.expense_date}
                  onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                  style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm font-normal"
                />
              </label>
              <textarea
                name="notes"
                aria-label="Notes"
                placeholder="Notes (optional)"
                value={form.notes || ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                rows={2}
                style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                className="w-full rounded-xl border px-3 py-2 text-sm"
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
            <h2 className="text-lg font-bold" style={{ color: "var(--ink)" }}>Delete Expense?</h2>
            <p className="text-sm" style={{ color: "var(--muted)" }}>
              Delete <strong>{confirmDelete.title}</strong> (₹{confirmDelete.amount})?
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
