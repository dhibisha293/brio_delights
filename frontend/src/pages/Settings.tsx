import { useEffect, useState } from "react";
import { Save, CheckCircle2 } from "lucide-react";
import { BusinessSettingsIn, getSettings, updateSettings } from "../api";
import { enablePushNotifications, setNotificationsEnabledFlag } from "../notifications";

export default function Settings() {
  const [form, setForm] = useState<BusinessSettingsIn>({
    display_name: "",
    bakery_name: "",
    phone: "",
    email: "",
    address: "",
    gst_number: "",
    tax_rate: 0,
    currency: "INR",
    invoice_prefix: "BRIO-",
    theme_preference: "system",
    notifications_enabled: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  const [pushError, setPushError] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const enablePush = async () => {
    setPushBusy(true);
    setPushStatus(null);
    setPushError(false);
    try {
      await enablePushNotifications();
      setForm((f) => ({ ...f, notifications_enabled: true }));
      setPushStatus("Notifications enabled on this device!");
    } catch (err) {
      setPushError(true);
      setPushStatus(err instanceof Error ? err.message : "Could not enable notifications.");
    } finally {
      setPushBusy(false);
    }
  };

  useEffect(() => {
    getSettings()
      .then((data) => {
        setForm({
          display_name: data.display_name,
          bakery_name: data.bakery_name,
          phone: data.phone || "",
          email: data.email || "",
          address: data.address || "",
          gst_number: data.gst_number || "",
          tax_rate: data.tax_rate,
          currency: data.currency,
          invoice_prefix: data.invoice_prefix,
          theme_preference: data.theme_preference,
          notifications_enabled: data.notifications_enabled,
        });
        setNotificationsEnabledFlag(data.notifications_enabled);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings."))
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateSettings(form);
      setNotificationsEnabledFlag(form.notifications_enabled);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: "52rem", margin: "0 auto" }} className="space-y-6">
      <div>
        <h1 style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: "2rem", color: "var(--ink)", margin: 0 }}>
          Settings
        </h1>
        <p style={{ marginTop: "0.25rem", color: "var(--muted)", fontWeight: 600 }}>
          Manage your bakery profile, tax &amp; billing, and preferences.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card py-12 text-center text-sm font-semibold" style={{ color: "var(--muted)" }}>
          Loading settings…
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="card space-y-4 p-6">
            <h2 className="text-base font-bold" style={{ color: "var(--ink)" }}>Business Profile</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="settings-display-name" style={{ color: "var(--muted)" }}>Display Name</label>
                <input
                  id="settings-display-name"
                  required
                  value={form.display_name}
                  onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="settings-bakery-name" style={{ color: "var(--muted)" }}>Bakery Name</label>
                <input
                  id="settings-bakery-name"
                  required
                  value={form.bakery_name}
                  onChange={(e) => setForm({ ...form, bakery_name: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="settings-phone" style={{ color: "var(--muted)" }}>Phone</label>
                <input
                  id="settings-phone"
                  value={form.phone || ""}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="settings-email" style={{ color: "var(--muted)" }}>Email</label>
                <input
                  id="settings-email"
                  type="email"
                  value={form.email || ""}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" htmlFor="settings-address" style={{ color: "var(--muted)" }}>Address</label>
              <input
                id="settings-address"
                value={form.address || ""}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
              />
            </div>
          </div>

          <div className="card space-y-4 p-6">
            <h2 className="text-base font-bold" style={{ color: "var(--ink)" }}>Tax &amp; Billing</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="settings-gst-tax-id" style={{ color: "var(--muted)" }}>GST / Tax ID</label>
                <input
                  id="settings-gst-tax-id"
                  value={form.gst_number || ""}
                  onChange={(e) => setForm({ ...form, gst_number: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="settings-tax-rate" style={{ color: "var(--muted)" }}>Tax Rate (%)</label>
                <input
                  id="settings-tax-rate"
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={form.tax_rate}
                  onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })}
                  className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="settings-currency" style={{ color: "var(--muted)" }}>Currency</label>
                <input
                  id="settings-currency"
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="settings-invoice-prefix" style={{ color: "var(--muted)" }}>Invoice Prefix</label>
                <input
                  id="settings-invoice-prefix"
                  value={form.invoice_prefix}
                  onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                />
              </div>
            </div>
          </div>

          <div className="card space-y-4 p-6">
            <h2 className="text-base font-bold" style={{ color: "var(--ink)" }}>Preferences</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold" htmlFor="settings-theme-preference" style={{ color: "var(--muted)" }}>Theme Preference</label>
                <select
                  id="settings-theme-preference"
                  value={form.theme_preference}
                  onChange={(e) => setForm({ ...form, theme_preference: e.target.value })}
                  className="w-full rounded-xl border px-3 py-2 text-sm" style={{ background: "var(--card)", color: "var(--ink)", borderColor: "var(--line)" }}
                >
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-sm font-semibold" style={{ color: "var(--ink)" }}>
                <input
                  type="checkbox"
                  checked={form.notifications_enabled}
                  onChange={(e) => setForm({ ...form, notifications_enabled: e.target.checked })}
                />
                Enable order notifications
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={enablePush}
                disabled={pushBusy}
                className="rounded-xl border border-lav-300 px-4 py-2 text-xs font-bold text-lav-700 hover:bg-lav-50"
              >
                Enable Phone / Browser Notifications
              </button>
              {pushStatus && (
                <span className={`text-xs font-semibold ${pushError ? "text-red-600" : "text-emerald-600"}`}>{pushStatus}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button type="submit" disabled={saving} className="btn-purple inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white">
              <Save size={16} /> {saving ? "Saving…" : "Save Settings"}
            </button>
            {saved && (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600">
                <CheckCircle2 size={16} /> Settings saved
              </span>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
