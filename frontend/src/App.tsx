import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./AuthContext";
import Layout from "./components/Layout";
import ErrorBoundary from "./components/ErrorBoundary";
import Dashboard from "./pages/Dashboard";
import Login from "./pages/Login";
import Admin from "./pages/Admin";

const Pantry = lazy(() => import("./pages/Pantry"));
const Recipes = lazy(() => import("./pages/Recipes"));
const Customers = lazy(() => import("./pages/Customers"));
const Orders = lazy(() => import("./pages/Orders"));
const Expenses = lazy(() => import("./pages/Expenses"));
const Offers = lazy(() => import("./pages/Offers"));
const Settings = lazy(() => import("./pages/Settings"));

export default function App() {
  const { ready } = useAuth();

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center text-lav-800">
        Loading…
      </div>
    );
  }

  const hasToken = Boolean(localStorage.getItem("brio_token"));
  const isAdmin = (() => {
    try {
      const p = JSON.parse(localStorage.getItem("brio_bakery_profile") || "{}");
      return Boolean(p && typeof p === "object" && p.is_admin);
    } catch {
      return false;
    }
  })();

  return (
    <ErrorBoundary>
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-lav-800 dark:text-lav-200">
          Loading…
        </div>
      }
    >
      <Routes>
        {/* Public Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Navigate to={hasToken ? (isAdmin ? "/admin" : "/dashboard") : "/login"} replace />} />

        {/* Authenticated Routes wrapped in Layout */}
        <Route element={hasToken ? <Layout /> : <Navigate to="/login" replace />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/pantry" element={<Pantry />} />
          <Route path="/recipes" element={<Recipes />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/offers" element={<Offers />} />
          <Route path="/admin" element={isAdmin ? <Admin /> : <Navigate to="/dashboard" replace />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/home" element={<Navigate to="/dashboard" replace />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
    </ErrorBoundary>
  );
}
