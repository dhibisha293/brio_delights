import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("App render error:", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const message = this.state.error.message || "Unexpected error while loading this page.";
    return (
      <div
        className="flex min-h-screen items-center justify-center p-4"
        style={{ background: "var(--bg)", color: "var(--ink)" }}
      >
        <div className="card w-full max-w-md space-y-4 p-6 text-center">
          <h1 style={{ fontFamily: "var(--serif)", fontSize: "1.5rem", margin: 0 }}>
            Something went wrong
          </h1>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            {message}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-purple rounded-xl px-4 py-2 text-sm font-semibold text-white"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem("brio_token");
                localStorage.removeItem("brio_bakery_profile");
                localStorage.removeItem("brio_admin_bakery_id");
                localStorage.removeItem("brio_admin_bakeries_cache");
                window.location.replace("/login");
              }}
              className="rounded-xl border border-lav-200 px-4 py-2 text-sm font-semibold"
              style={{ color: "var(--ink)" }}
            >
              Sign Out &amp; Retry
            </button>
          </div>
        </div>
      </div>
    );
  }
}
