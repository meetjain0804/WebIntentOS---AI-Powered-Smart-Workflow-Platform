import { useEffect, useState, type ReactNode } from "react";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import {
  LayoutGrid,
  Sparkles,
  Package,
  CreditCard,
  ChartNoAxesColumnIncreasing,
  Workflow,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  LogOut,
  Sun,
  Moon,
  ShieldCheck,
  X,
  ArrowUpRight,
  LockKeyhole,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DEMO_MODE, API_BASE_URL } from "@/api/client";
import { useSession } from "@/hooks/use-session";
import { Brand } from "./shared";
import { AuthLayout } from "./auth-layout";
import { LandingPage } from "./landing";
const navigation = [
  { name: "Overview", to: "/dashboard", icon: LayoutGrid, permission: "" },
  { name: "AI Workspace", to: "/", icon: Sparkles, permission: "" },
  { name: "Products", to: "/products", icon: Package, permission: "products.view" },
  { name: "Payments", to: "/payments", icon: CreditCard, permission: "payments.view" },
  {
    name: "Reports",
    to: "/reports",
    icon: ChartNoAxesColumnIncreasing,
    permission: "reports.view",
  },
  { name: "Workflows", to: "/workflows", icon: Workflow, permission: "workflows.view" },
  { name: "Audit History", to: "/audit", icon: History, permission: "audit.view" },
] as const;
export function AppShell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const { user, can, logout, switchRole } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const theme = localStorage.getItem("webintent-theme");
    if (theme === "dark") {
      setDark(true);
      document.documentElement.classList.add("dark");
    }
  }, []);
  const toggleTheme = () => {
    setDark(!dark);
    document.documentElement.classList.toggle("dark", !dark);
    localStorage.setItem("webintent-theme", !dark ? "dark" : "light");
  };
  if (path === "/login" || path === "/register") return children;
  if (!user && path === "/") return <LandingPage />;
  if (!user)
    return (
      <AuthLayout>
        <div className="auth-card auth-session-card">
          <div className="auth-card-icon">
            <LockKeyhole size={20} aria-hidden="true" />
          </div>
          <p className="auth-card-eyebrow">SECURE WORKSPACE ACCESS</p>
          <h2>Session inactive</h2>
          <p className="auth-card-description">
            Sign in to return to your workspace and continue planning workflows.
          </p>
          <Button asChild className="auth-submit">
            <Link to="/login">
              Sign in <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <p className="auth-form-footnote">
          <ShieldCheck size={14} aria-hidden="true" /> Your workspace is available after sign-in.
        </p>
      </AuthLayout>
    );
  const active = path.startsWith("/workflow/")
    ? navigation.find((item) => item.to === "/workflows")
    : navigation.find((n) => n.to === path || (n.to !== "/" && path.startsWith(`${n.to}/`)));
  return (
    <div className="app-shell">
      <div className={`sidebar-spacer ${collapsed ? "collapsed" : ""}`} />
      {mobileOpen && (
        <div
          className="fixed inset-0 z-20 bg-overlay sm:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`app-sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "" : "mobile-hidden"}`}
        aria-label="Main navigation"
      >
        {collapsed ? (
          <div className="brand px-5">
            <span className="brand-mark">
              <Workflow />
            </span>
          </div>
        ) : (
          <Brand />
        )}
        {!collapsed && (
          <div className="org-switch">
            <span className="org-avatar">W</span>
            <div className="flex-1">
              <div className="text-xs font-semibold">My workspace</div>
              <div className="mt-1 text-[10px] text-muted-foreground">
                {DEMO_MODE ? "Demo organization" : "Organization"}
              </div>
            </div>
            <ChevronDown size={13} className="text-muted-foreground" />
          </div>
        )}
        {!collapsed && <div className="nav-label">Workspace</div>}
        <nav className="sidebar-nav">
          {navigation
            .filter((n) => !n.permission || can(n.permission))
            .map((n) => (
              <Link
                key={n.to}
                to={n.to}
                search={{}}
                activeOptions={{ exact: n.to === "/" }}
                title={collapsed ? n.name : undefined}
                className={`sidebar-link ${active?.to === n.to ? "active" : ""}`}
                onClick={() => setMobileOpen(false)}
              >
                <n.icon />
                {!collapsed && (
                  <>
                    <span>{n.name}</span>
                    {n.to === "/" && <span className="ml-auto text-[9px] font-semibold">AI</span>}
                  </>
                )}
              </Link>
            ))}
        </nav>
        <div className="sidebar-footer">
          {!collapsed && (
            <div className="connection-status">
              <span className="status-dot" />
              {DEMO_MODE ? "Demo environment" : "Live API environment"}
            </div>
          )}
          <Button
            variant="ghost"
            className="w-full justify-start text-muted-foreground"
            onClick={() => setHelp(true)}
            title="Workspace information"
          >
            <CircleHelp />
            {!collapsed && (
              <span>
                Help & resources <ArrowUpRight className="ml-2 inline size-3" />
              </span>
            )}
          </Button>
          {!collapsed && (
            <p className="ml-3 mt-5 text-[10px] text-muted-foreground">
              WebIntentOS <span className="ml-2">v1.0</span>
            </p>
          )}
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              className="hidden sm:inline-flex"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="sm:hidden"
              aria-label="Toggle navigation"
              onClick={() => {
                setCollapsed(false);
                setMobileOpen(!mobileOpen);
              }}
            >
              {mobileOpen ? <X /> : <PanelLeftOpen />}
            </Button>
            <div className="breadcrumb">
              <span className="breadcrumb-home">Workspace</span>
              <ChevronRight className="breadcrumb-home" size={12} />
              <strong>{active?.name || "Workspace"}</strong>
            </div>
          </div>
          <div className="topbar-right">
            {path !== "/" && (
              <Button asChild variant="outline" size="sm" className="topbar-intent-action">
                <Link to="/" search={{}}>
                  <Sparkles size={14} />
                  <span>Describe a goal</span>
                </Link>
              </Button>
            )}
            {DEMO_MODE && (
              <span className="demo-badge">
                <span className="h-1 w-1 rounded-full bg-current" />
                Demo mode
              </span>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={dark ? "Use light theme" : "Use dark theme"}
              title={dark ? "Use light theme" : "Use dark theme"}
              onClick={toggleTheme}
            >
              {dark ? <Sun /> : <Moon />}
            </Button>
            <span className="h-6 border-l border-border" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2 px-0" aria-label="User menu">
                  <span className="user-avatar">
                    {user.name
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .slice(0, 2)}
                  </span>
                  <ChevronDown className="size-3 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-56">
                <DropdownMenuLabel>
                  {user.name}
                  <div className="mt-1 text-[10px] font-normal text-muted-foreground">
                    {user.email} · {user.roles.join(", ")}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {DEMO_MODE && (
                  <>
                    <DropdownMenuLabel className="text-xs text-muted-foreground">
                      Demonstration account
                    </DropdownMenuLabel>
                    {(["Admin", "Manager", "Support"] as const).map((role) => (
                      <DropdownMenuItem
                        key={role}
                        onClick={() => {
                          switchRole(role);
                          void navigate({ to: "/" });
                        }}
                      >
                        <ShieldCheck size={14} />
                        {role}
                        {user.roles.includes(role) ? " ✓" : ""}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem
                  onClick={() => {
                    logout();
                    void navigate({ to: "/login" });
                  }}
                >
                  <LogOut size={14} />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="page-content">{children}</main>
      </div>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent>
          <DialogTitle>Workspace information</DialogTitle>
          <DialogDescription>
            {DEMO_MODE
              ? "This is a simulated environment. Planning, execution and all business records are deterministic demonstrations."
              : `Connected to your API at ${API_BASE_URL}. Backend permissions are authoritative.`}
          </DialogDescription>
          <div className="notice">
            <ShieldCheck size={20} />
            <p>
              Workflows are reviewed before execution. Operations requiring confirmation need
              approval and a separate execution request. Access tokens are kept in memory; reloading
              a live session may require sign-in.
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            Frontend integration and CORS details are included in the project README.
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
