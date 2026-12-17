import { useNavigate } from "react-router-dom";
import { useAuth } from "../../AuthContext";
import ThemeToggle from "./ThemeToggle";

interface TopBarProps {
  title?: string;
}

export default function TopBar({ title = "Dashboard" }: TopBarProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  let stored: { display_name?: string; bakery_name?: string; is_admin?: boolean } = {};
  try {
    stored = JSON.parse(localStorage.getItem("brio_bakery_profile") || "{}");
  } catch {
    stored = {};
  }
  const displayName = stored.display_name || user?.display_name || "Admin";
  const bakeryName = stored.bakery_name || user?.bakery_name || "Brio Delights";
  const isAdmin = Boolean(stored.is_admin);
  const initial = displayName.charAt(0).toUpperCase();

  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <header className="top">
      <div>
        <h2>{title}</h2>
        <time id="today">{today}</time>
      </div>
      <div className="top-right">
        {isAdmin && (
          <button
            type="button"
            onClick={() => navigate("/admin")}
            style={{
              border: "1px solid var(--line)",
              background: "var(--card)",
              color: "var(--hero)",
              borderRadius: "999px",
              padding: "6px 12px",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Switch
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem("brio_token");
            localStorage.removeItem("brio_bakery_profile");
            localStorage.removeItem("brio_menu_overrides");
            localStorage.removeItem("brio_admin_bakery_id");
            localStorage.removeItem("brio_dashboard_cache_v1");
            navigate("/login");
          }}
          style={{
            border: "1px solid var(--line)",
            background: "var(--card)",
            color: "var(--muted)",
            borderRadius: "999px",
            padding: "6px 12px",
            fontSize: "12px",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Logout
        </button>
        <ThemeToggle />
        <div className="me">
          <div className="me-avatar" aria-hidden="true">
            {initial}
          </div>
          <div>
            <b>{displayName}</b>
            <span>{bakeryName}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
