import { NavLink } from "react-router-dom";
import { useAuth } from "../../AuthContext";

export default function Sidebar() {
  const { user } = useAuth();
  let stored: { bakery_name?: string; logo_url?: string } = {};
  try {
    const parsed = JSON.parse(localStorage.getItem("brio_bakery_profile") || "{}");
    stored = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    stored = {};
  }
  const bakeryName = stored.bakery_name || user?.bakery_name || "Brio Delights";
  const logoUrl = stored.logo_url;

  const navLinks = [
    { to: "/dashboard", label: "Dashboard", icon: "#i-home" },
    { to: "/pantry", label: "Pantry", icon: "#i-box" },
    { to: "/recipes", label: "Recipes", icon: "#i-book" },
    { to: "/customers", label: "Customers", icon: "#i-users" },
    { to: "/orders", label: "Orders", icon: "#i-cart" },
    { to: "/expenses", label: "Expenses", icon: "#i-card" },
    { to: "/offers", label: "Offers", icon: "#i-tag" },
  ];

  return (
    <aside className="rail">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          {logoUrl ? (
            <img src={logoUrl} alt={bakeryName} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
          ) : (
            "🧁"
          )}
        </div>
        <div>
          <div className="brand-name">{bakeryName}</div>
          <div className="brand-sub">Bakery Manager</div>
        </div>
      </div>
      <nav className="nav" aria-label="Main">
        {navLinks.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => (isActive ? "active" : "")}
          >
            <svg className="icon">
              <use href={item.icon} />
            </svg>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
