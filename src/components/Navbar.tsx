import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BarChart3,
  LayoutDashboard,
  Crosshair,
  Newspaper,
  Scale,
  Activity,
  Menu,
} from "lucide-react";
import GlobalSearch from "@/components/GlobalSearch";
import PWAInstallButton from "@/components/PWAInstallButton";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const navItems = [
  { path: "/dashboard", label: "Terminal", icon: LayoutDashboard },
  { path: "/scanner", label: "Scanner", icon: Crosshair },
  { path: "/ai-intelligence", label: "News & Alerts", icon: Newspaper },
  { path: "/ai-performance", label: "Calibration", icon: Scale },
  { path: "/stocks", label: "Stocks", icon: BarChart3 },
  { path: "/sectors", label: "Sectors", icon: Activity },
];

const Navbar = () => {
  const location = useLocation();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur-md">
      <div className="container mx-auto flex h-14 items-center justify-between gap-3 px-3 sm:h-15 sm:px-4 lg:px-8">
        {/* Brand */}
        <Link to="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary">
            <BarChart3 className="h-4 w-4 text-primary-foreground" />
          </div>
          <span className="text-base font-bold tracking-tight text-foreground">
            Predict<span className="text-primary">Wise</span>
          </span>
        </Link>

        {/* Global Search */}
        <div className="mx-1 min-w-0 flex-1 lg:max-w-xs">
          <GlobalSearch />
        </div>

        {/* Desktop Navigation */}
        <nav aria-label="Main navigation" className="hidden shrink-0 items-center gap-1 lg:flex">
          {navItems.map(({ path, label, icon: Icon }) => {
            const active =
              location.pathname === path ||
              (path === "/dashboard" && location.pathname === "/");
            return (
              <Link
                key={path}
                to={path}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </Link>
            );
          })}
          <PWAInstallButton compact />
        </nav>

        {/* Mobile Menu */}
        <div className="flex shrink-0 items-center gap-1.5 lg:hidden">
          <PWAInstallButton compact />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Open navigation menu"
                className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Menu className="h-5 w-5" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72 p-0">
              <SheetHeader className="border-b border-border px-5 py-4">
                <SheetTitle className="flex items-center gap-2 text-left text-base font-bold">
                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary">
                    <BarChart3 className="h-3.5 w-3.5 text-primary-foreground" />
                  </div>
                  Predict<span className="text-primary">Wise</span>
                </SheetTitle>
              </SheetHeader>

              <nav className="flex flex-col gap-1 p-4">
                {navItems.map(({ path, label, icon: Icon }) => {
                  const active =
                    location.pathname === path ||
                    (path === "/dashboard" && location.pathname === "/");
                  return (
                    <Link
                      key={path}
                      to={path}
                      onClick={() => setOpen(false)}
                      className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? "bg-primary/15 text-primary"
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
