import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import StockDetail from "./pages/StockDetail";
import Screener from "./pages/Screener";
import AllStocks from "./pages/AllStocks";
import MutualFunds from "./pages/MutualFunds";
import MutualFundDetail from "./pages/MutualFundDetail";
import AIPerformance from "./pages/AIPerformance";
import AIIntelligence from "./pages/AIIntelligence";
import PortfolioPage from "./pages/PortfolioPage";
import SectorAnalysis from "./pages/SectorAnalysis";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/stocks" element={<AllStocks />} />
          <Route path="/mutual-funds" element={<MutualFunds />} />
          <Route path="/mutual-funds/:schemeCode" element={<MutualFundDetail />} />
          <Route path="/stock/:id" element={<StockDetail />} />
          <Route path="/ai-performance" element={<AIPerformance />} />
          <Route path="/ai-intelligence" element={<AIIntelligence />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/sectors" element={<SectorAnalysis />} />
          <Route path="/screener" element={<Screener />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
