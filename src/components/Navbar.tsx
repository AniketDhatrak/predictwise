import { Link, useLocation } from "react-router-dom";
import { TrendingUp, BarChart3, LayoutDashboard, Landmark, ListFilter, Brain } from "lucide-react";
import GlobalSearch from "@/components/GlobalSearch";

const navItems = [
  { path: "/", label: "Home", icon: TrendingUp },
  { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/stocks", label: "Stocks", icon: BarChart3 },
  { path: "/mutual-funds", label: "Funds", icon: Landmark },
  { path: "/ai-performance", label: "AI Stats", icon: Brain },
  { path: "/screener", label: "Screener", icon: ListFilter },
];

const Navbar = () => {
  const location = useLocation();

  return (
    <header className="sticky top-0 z-50 border-b border-border/50 bg-background/80 backdrop-blur-xl">
      <div className="container flex h-16 items-center gap-4">
        <Link to="/" className="flex shrink-0 items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary">
            <BarChart3 className="h-5 w-5 text-primary-foreground" />
          </div>
          <span className="hidden text-lg font-bold tracking-tight sm:inline">
            Stock<span className="text-primary">Sense</span> AI
          </span>
        </Link>

        {/* Search bar — always visible */}
        <div className="flex-1 flex justify-center">
          <GlobalSearch />
        </div>

        <nav className="flex shrink-0 items-center gap-0.5">
          {navItems.map(({ path, label, icon: Icon }) => {
            const active = location.pathname === path;
            return (
              <Link
                key={path}
                to={path}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
};

export default Navbar;
