import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { authApi } from "@/api/auth";
import { DEMO_MODE, setAuth, setUnauthorizedHandler } from "@/api/client";
import { demoUser } from "@/mocks/fixtures";
import { switchDemoRole } from "@/mocks/adapter";
import type { User, Role, IntentContext, Report } from "@/types";
interface Session {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  switchRole: (role: Role) => void;
  can: (permission: string) => boolean;
  context: IntentContext;
  setContext: (context: IntentContext) => void;
  reports: Report[];
  addReport: (report: Report) => void;
}
const SessionContext = createContext<Session | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => (DEMO_MODE ? demoUser() : null));
  const [context, setContext] = useState<IntentContext>({
    current_route: "/dashboard",
    timezone: "Asia/Kolkata",
  });
  const [reports, setReports] = useState<Report[]>([]);
  const queryClient = useQueryClient();
  const logout = () => {
    setAuth(null);
    setUser(null);
    setReports([]);
    setContext({ current_route: "/dashboard", timezone: "Asia/Kolkata" });
    queryClient.clear();
  };
  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(() => {});
  }, [queryClient]);
  const login = async (email: string, password: string) => {
    const token = await authApi.login({ email, password });
    setAuth(token.access_token, token.expires_at);
    try {
      const me = await authApi.me();
      queryClient.clear();
      setUser(me);
    } catch (error) {
      setAuth(null);
      throw error;
    }
  };
  const switchRole = (role: Role) => {
    queryClient.clear();
    setReports([]);
    setContext({ current_route: "/dashboard", timezone: context.timezone });
    setUser(switchDemoRole(role));
  };
  return (
    <SessionContext.Provider
      value={{
        user,
        login,
        logout,
        switchRole,
        can: (permission) => user?.permissions.includes(permission) === true,
        context,
        setContext,
        reports,
        addReport: (report) =>
          setReports((previous) =>
            previous.some((r) => r.id === report.id) ? previous : [report, ...previous],
          ),
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}
export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Session provider is required");
  return value;
}
