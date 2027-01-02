import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { type User } from "./api";

type AuthContextValue = {
  user: User | null;
  ready: boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // The bakery profile saved at login (or by the admin bakery switch).
    let profile: Partial<User> & { user_id?: string } = {};
    try {
      const parsed = JSON.parse(localStorage.getItem("brio_bakery_profile") || "{}");
      profile = parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      // ignore a corrupt profile
    }
    setUser({
      id: profile.user_id || profile.id || "",
      email: profile.email || "",
      display_name: profile.display_name || "Baker",
      bakery_name: profile.bakery_name || "Brio Delights",
    });
    setReady(true);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
    }),
    [user, ready],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
