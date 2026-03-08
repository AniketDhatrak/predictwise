import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { TrendingUp, BarChart3, LayoutDashboard, Landmark, ListFilter, Brain, Menu, X, Zap, PieChart, Activity } from "lucide-react";
import GlobalSearch from "@/components/GlobalSearch";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const navItems = [
  { path: "/", label: "Home", icon: TrendingUp },
  { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/stocks", label: "Stocks", icon: BarChart3 },
  { path: "/sectors", label: "Sectors", icon: Activity },
  { path: "/mutual-funds", label: "Funds", icon: Landmark },
  { path: "/ai-intelligence", label: "AI Intel", icon: Zap },
  { path: "/portfolio", label: "Portfolio", icon: PieChart },
  { path: "/ai-performance", label: "AI Stats", icon: Brain },
];

const Navbar = () => {
  const location = useLocation();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-border/50 bg-background/80 backdrop-blur-xl">
      <div className="container flex h-14 items-center gap-2 px-3 sm:h-16 sm:gap-3 sm:px-4 lg:px-8">
        {/* Logo */}
        <Link to="/" className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary sm:h-9 sm:w-9">
            <BarChart3 className="h-3.5 w-3.5 text-primary-foreground sm:h-5 sm:w-5" />
          </div>
          <span className="text-sm font-bold tracking-tight sm:text-lg">
            Predict<span className="text-primary">Wise</span>
          </span>
        </Link>

        {/* Search — hidden on small screens, visible on lg+ */}
        <div className="hidden flex-1 justify-center lg:flex">
          <GlobalSearch />
        </div>

        {/* Desktop nav — scrollable on medium screens */}
        <nav className="hidden shrink-0 items-center gap-0.5 lg:flex">
          {navItems.map(({ path, label, icon: Icon }) => {
            const active = location.pathname === path;
            return (
              <Link
                key={path}
                to={path}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Mobile/tablet hamburger */}
        <div className="ml-auto flex items-center gap-2 lg:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <button className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
                <Menu className="h-5 w-5" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72 p-0">
              <SheetHeader className="border-b border-border/50 px-5 py-4">
                <SheetTitle className="flex items-center gap-2 text-left text-base font-bold">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary">
                    <BarChart3 className="h-3.5 w-3.5 text-primary-foreground" />
                  </div>
                  Predict<span className="text-primary">Wise</span> AI
                </SheetTitle>
              </SheetHeader>

              {/* Mobile search */}
              <div className="border-b border-border/50 px-4 py-3">
                <GlobalSearch />
              </div>

              <nav className="flex flex-col gap-1 p-4">
                {navItems.map(({ path, label, icon: Icon }) => {
                  const active = location.pathname === path;
                  return (
                    <Link
                      key={path}
                      to={path}
                      onClick={() => setOpen(false)}
                      className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? "bg-primary/10 text-primary"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {label}
                    </Link>
                  );
                })}
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
