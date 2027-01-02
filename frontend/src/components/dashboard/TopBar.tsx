import { useState } from "react";
import { clearDataCaches } from "../../api";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../AuthContext";
import ThemeToggle from "./ThemeToggle";

interface TopBarProps {
  title?: string;
}

export default function TopBar({ title = "Dashboard" }: TopBarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useAuth();
  let stored: { display_name?: string; bakery_name?: string; is_admin?: boolean } = {};
  try {
    const parsed = JSON.parse(localStorage.getItem("brio_bakery_profile") || "{}");
    stored = parsed && typeof parsed === "object" ? parsed : {};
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
        {isAdmin && location.pathname !== "/admin" && (
          <button
            type="button"
            onClick={() => navigate("/admin")}
            style={{
              border: "1px solid var(--line)",
              background: "var(--card)",
              color: "var(--ink)",
              borderRadius: "999px",
              padding: "6px 12px",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            Switch
          </button>
        )}
        <ThemeToggle />
        <div style={{ position: "relative" }}>
          <div
            className="me"
            role="button"
            tabIndex={0}
            onClick={() => setMenuOpen((v) => !v)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setMenuOpen((v) => !v);
            }}
            style={{ cursor: "pointer" }}
          >
            <div className="me-avatar" aria-hidden="true">
              {initial}
            </div>
            <div>
              <b>{displayName}</b>
              <span>{bakeryName}</span>
            </div>
          </div>
          {menuOpen && (
            <div
              style={{
                position: "absolute",
                right: 0,
                top: "calc(100% + 8px)",
                background: "var(--bg)",
                border: "1px solid var(--line)",
                borderRadius: "12px",
                padding: "6px",
                boxShadow: "0 10px 24px rgba(0,0,0,0.12)",
                zIndex: 60,
                minWidth: "130px",
              }}
            >
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate("/admin");
                  }}
                  style={{
                    width: "100%",
                    border: 0,
                    background: "transparent",
                    color: "var(--ink)",
                    borderRadius: "8px",
                    padding: "8px 12px",
                    fontSize: "13px",
                    fontWeight: 700,
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  Admin Panel
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate("/settings");
                }}
                style={{
                  width: "100%",
                  border: 0,
                  background: "transparent",
                  color: "var(--ink)",
                  borderRadius: "8px",
                  padding: "8px 12px",
                  fontSize: "13px",
                  fontWeight: 700,
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem("brio_token");
                  localStorage.removeItem("brio_bakery_profile");
                  localStorage.removeItem("brio_menu_overrides");
                  localStorage.removeItem("brio_admin_bakery_id");
                  localStorage.removeItem("brio_admin_bakeries_cache");
                  clearDataCaches();
                  navigate("/login");
                }}
                style={{
                  width: "100%",
                  border: 0,
                  background: "transparent",
                  color: "#dc2626",
                  borderRadius: "8px",
                  padding: "8px 12px",
                  fontSize: "13px",
                  fontWeight: 700,
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
