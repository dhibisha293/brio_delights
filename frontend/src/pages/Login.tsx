import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, Mail } from "lucide-react";
import { loginUser } from "../api";

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await loginUser(email.trim(), password);
      localStorage.setItem("brio_token", res.access_token);
      localStorage.removeItem("brio_admin_bakery_id");
      localStorage.setItem(
        "brio_bakery_profile",
        JSON.stringify({
          user_id: res.user_id,
          email: res.email,
          display_name: res.display_name,
          bakery_name: res.bakery_name,
          logo_url: res.logo_url || "/logo.jpg",
          is_admin: res.is_admin,
        })
      );
      localStorage.setItem("brio_menu_overrides", JSON.stringify(res.menu_overrides || {}));
      localStorage.removeItem("brio_dashboard_cache_v1");
      localStorage.removeItem("brio_orders_cache_v1");

      document.title = `${res.bakery_name} · Bakery Manager`;
      if (res.logo_url) {
        const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
        if (icon) icon.href = res.logo_url;
      }
      navigate(res.is_admin ? "/admin" : "/dashboard");
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4" style={{ background: "var(--bg)" }}>
      <form onSubmit={handleSubmit} className="card w-full max-w-md space-y-5 p-8">
        <div className="text-center">
          <img
            src="/logo.jpg"
            alt="Bakery Logo"
            className="mx-auto mb-3 h-16 w-16 rounded-full object-cover shadow"
          />
          <h1 style={{ fontFamily: "var(--serif)", fontSize: "1.8rem", color: "var(--ink)", margin: 0 }}>
            Bakery Sign In
          </h1>
          <p className="mt-1 text-xs font-semibold" style={{ color: "var(--muted)" }}>
            Sign in with your bakery email and password
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div className="relative">
            <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lav-500" />
            <input
              id="login-email"
              name="email"
              type="text"
              autoComplete="username"
              required
              placeholder="Username or Email *"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-lav-200 py-2.5 pl-10 pr-4 text-sm"
            />
          </div>
          <div className="relative">
            <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lav-500" />
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              placeholder="Password *"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-lav-200 py-2.5 pl-10 pr-4 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-purple w-full rounded-xl py-2.5 text-sm font-semibold text-white"
        >
          {loading ? "Signing in…" : "Sign In"}
        </button>
      </form>
    </div>
  );
}
