import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authApi, clearUserStorage, type AuthUser, type LoginConfigResponse, type UserRole } from "@/lib/api";
import { resolveLogoSrc } from "@/lib/logo";

interface AuthCtx {
  user: AuthUser | null;
  config: LoginConfigResponse | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string, role?: UserRole) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [config, setConfig] = useState<LoginConfigResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    authApi
      .getConfig()
      .then(setConfig)
      .catch(() => {
        /* backend offline */
      });
  }, []);

  useEffect(() => {
    const isStudentRoute = typeof window !== "undefined" && window.location.pathname.startsWith("/student");
    if (isStudentRoute) {
      setLoading(false);
      return;
    }

    let active = true;
    authApi
      .me()
      .then((profile) => {
        if (!active) return;
        setUser(profile.role === "student" ? null : profile);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      clearUserStorage();
    };
    window.addEventListener("tudy:unauthorized", onUnauthorized);
    return () => window.removeEventListener("tudy:unauthorized", onUnauthorized);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await authApi.login({ email, password });
    setUser(res.user);
  }, []);

  const register = useCallback(async (fullName: string, email: string, password: string, role?: UserRole) => {
    const res = await authApi.register({ fullName, email, password, role });
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      /* ignore network errors on logout */
    } finally {
      setUser(null);
      clearUserStorage();
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const [profile] = await Promise.all([
      authApi.me(),
      authApi.getConfig().then(setConfig).catch(() => {}),
    ]);
    setUser(profile.role === "student" ? null : profile);
  }, []);

  useEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (icon) icon.href = resolveLogoSrc(config?.instituteLogo);
  }, [config?.instituteLogo]);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      config,
      loading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      refreshUser,
    }),
    [user, config, loading, login, register, logout, refreshUser],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
