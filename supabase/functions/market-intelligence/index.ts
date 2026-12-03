import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  getRestrictedCorsHeaders,
  requireSupabaseJwt,
  enforceEdgeRateLimit,
  sanitizeUntrustedForAi,
} from "../_shared/security.ts";

serve(async (req) => {
  const corsHeaders = getRestrictedCorsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });

  try {
    const auth = await requireSupabaseJwt(req, corsHeaders);
    if (!auth.ok) return auth.response;

    const rateLimited = await enforceEdgeRateLimit(
      auth.admin,
      auth.user.id,
      "market-intelligence",
      20,
      60,
      corsHeaders
    );
    if (rateLimited) return rateLimited;

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const body = await req.json();
    const { action, stocks, portfolio, marketData } = body;

    if (!action || typeof action !== "string") throw new Error("Missing action parameter");

    let systemPrompt = "";
    let userPrompt = "";
    let toolDef: any = null;

    const stocksSummary = (Array.isArray(stocks) ? stocks : []).slice(0, 40).map((s: any) =>
      sanitizeUntrustedForAi(
        `${s.symbol}: ₹${s.cmp} (${s.changePct > 0 ? '+' : ''}${s.changePct?.toFixed?.(2) ?? 0}%) RSI:${s.technicals?.rsi || 'N/A'} ROE:${s.fundamentals?.roe || 'N/A'}% Vol:${s.volume || 'N/A'} Sector:${s.sector}`,
        160
      )
    ).join('\n');

    // ─── SWING TRADE SCANNER ───
    if (action === "swing_scan") {
      systemPrompt = "You are a professional swing trade scanner for Indian stock markets. Identify short-term trading opportunities based on technical momentum, volume breakouts, and price patterns. Be specific with target prices and stop losses.";
      userPrompt = `Analyze these Indian stocks for swing trading opportunities (1-day to 1-month horizon):

${stocksSummary}

Market Context: NIFTY ${marketData?.niftyChange > 0 ? 'up' : 'down'} ${marketData?.niftyChangePct || 0}%

Identify the top 5-8 best swing trade setups. For each, analyze momentum, volume, breakout patterns, RSI/MACD signals, and support/resistance.`;

      toolDef = {
        name: "swing_trade_results",
        description: "Return swing trade opportunities",
        parameters: {
          type: "object",
          properties: {
            opportunities: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  symbol: { type: "string" },
                  name: { type: "string" },
                  currentPrice: { type: "number" },
                  targetPrice: { type: "number" },
                  stopLoss: { type: "number" },
                  expectedMove: { type: "number", description: "Expected % move" },
                  riskLevel: { type: "string", enum: ["Low", "Medium", "High"] },
                  confidence: { type: "number" },
                  timeframe: { type: "string", enum: ["1 day", "3 days", "1 week", "1 month"] },
                  signal: { type: "string", enum: ["Strong Buy", "Buy", "Hold"] },
                  reasoning: { type: "string" },
                  keyIndicators: { type: "array", items: { type: "string" } },
                },
                required: ["symbol", "name", "currentPrice", "targetPrice", "stopLoss", "expectedMove", "riskLevel", "confidence", "timeframe", "signal", "reasoning", "keyIndicators"],
                additionalProperties: false,
              },
            },
            marketSummary: { type: "string" },
          },
          required: ["opportunities", "marketSummary"],
          additionalProperties: false,
        },
      };
    }

    // ─── LONG-TERM COMPOUNDER FINDER ───
    else if (action === "compounder_scan") {
      systemPrompt = "You are a long-term value investment analyst specializing in Indian markets. Identify companies with strong compounding potential based on fundamentals, management quality, and growth trajectories.";
      userPrompt = `Analyze these Indian stocks for long-term compounding potential (3-5 year horizon):

${stocksSummary}

Identify the top 5-8 best long-term compounders. Evaluate revenue growth consistency, ROE/ROCE trends, debt levels, promoter integrity, and sector tailwinds.`;

      toolDef = {
        name: "compounder_results",
        description: "Return long-term compounder analysis",
        parameters: {
          type: "object",
          properties: {
            compounders: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  symbol: { type: "string" },
                  name: { type: "string" },
                  growthScore: { type: "number", description: "0-100 long-term growth score" },
                  fundamentalStrength: { type: "number", description: "0-100" },
                  estimatedCAGR: { type: "number", description: "Estimated 5-year CAGR %" },
                  riskLevel: { type: "string", enum: ["Low", "Medium", "High"] },
                  moatType: { type: "string", description: "Type of competitive moat" },
                  reasoning: { type: "string" },
                  strengths: { type: "array", items: { type: "string" } },
                  risks: { type: "array", items: { type: "string" } },
                },
                required: ["symbol", "name", "growthScore", "fundamentalStrength", "estimatedCAGR", "riskLevel", "moatType", "reasoning", "strengths", "risks"],
                additionalProperties: false,
              },
            },
          },
          required: ["compounders"],
          additionalProperties: false,
        },
      };
    }

    // ─── ANOMALY DETECTION ───
    else if (action === "anomaly_detect") {
      systemPrompt = "You are a market surveillance AI for Indian stock markets. Detect unusual trading patterns that may indicate insider trading, pump-and-dump schemes, or market manipulation. Be analytical and evidence-based.";
      userPrompt = `Analyze these Indian stocks for suspicious trading anomalies:

${stocksSummary}

Look for: abnormal volume spikes, sudden price movements without news, unusual derivative activity patterns, low-cap stocks with extreme moves, social media hype without fundamental basis. Flag any stocks showing manipulation risk.`;

      toolDef = {
        name: "anomaly_results",
        description: "Return market anomaly detection results",
        parameters: {
          type: "object",
          properties: {
            anomalies: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  symbol: { type: "string" },
                  name: { type: "string" },
                  anomalyScore: { type: "number", description: "0-100 suspicion score" },
                  anomalyType: { type: "string", enum: ["Volume Spike", "Price Manipulation", "Pump & Dump", "Insider Activity", "Unusual Pattern"] },
                  volumeAnomaly: { type: "number", description: "Volume % above normal" },
                  priceAnomaly: { type: "number", description: "Abnormal price move %" },
                  riskLevel: { type: "string", enum: ["Low", "Medium", "High", "Critical"] },
                  reasoning: { type: "string" },
                  signals: { type: "array", items: { type: "string" } },
                },
                required: ["symbol", "name", "anomalyScore", "anomalyType", "volumeAnomaly", "priceAnomaly", "riskLevel", "reasoning", "signals"],
                additionalProperties: false,
              },
            },
            overallMarketHealth: { type: "string" },
          },
          required: ["anomalies", "overallMarketHealth"],
          additionalProperties: false,
        },
      };
    }

    // ─── MARKET RISK / CRASH PREDICTOR ───
    else if (action === "market_risk") {
      systemPrompt = "You are a macro market risk analyst for Indian markets. Analyze systemic risk indicators, market breadth, volatility, and macro factors to assess overall market health and crash probability.";
      userPrompt = `Analyze current Indian market conditions for systemic risk:

Market Data:
NIFTY: ${marketData?.niftyValue || 'N/A'} (${marketData?.niftyChangePct || 0}%)
SENSEX: ${marketData?.sensexValue || 'N/A'} (${marketData?.sensexChangePct || 0}%)

Stock Data (for breadth analysis):
${stocksSummary}

Sector Performance:
${(marketData?.sectors || []).map((s: any) => `${s.name}: ${s.change > 0 ? '+' : ''}${s.change}% (${s.momentum})`).join('\n')}

Analyze: market breadth, sector divergence, volatility patterns, valuation levels, macro risks (global rates, FII flows, rupee strength). Estimate crash probability.`;

      toolDef = {
        name: "market_risk_results",
        description: "Return market risk assessment",
        parameters: {
          type: "object",
          properties: {
            riskLevel: { type: "string", enum: ["Low", "Moderate", "Elevated", "High", "Critical"] },
            crashProbability: { type: "number", description: "0-100 crash probability for next 30 days" },
            marketBias: { type: "string", enum: ["Strong Bullish", "Bullish", "Neutral", "Bearish", "Strong Bearish"] },
            vixEstimate: { type: "number", description: "Estimated India VIX level" },
            breadthScore: { type: "number", description: "Market breadth 0-100" },
            summary: { type: "string" },
            bullishFactors: { type: "array", items: { type: "string" } },
            bearishFactors: { type: "array", items: { type: "string" } },
            sectorAlerts: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  sector: { type: "string" },
                  alert: { type: "string" },
                  risk: { type: "string", enum: ["Low", "Medium", "High"] },
                },
                required: ["sector", "alert", "risk"],
                additionalProperties: false,
              },
            },
          },
          required: ["riskLevel", "crashProbability", "marketBias", "vixEstimate", "breadthScore", "summary", "bullishFactors", "bearishFactors", "sectorAlerts"],
          additionalProperties: false,
        },
      };
    }

    // ─── PORTFOLIO OPTIMIZER ───
    else if (action === "optimize_portfolio") {
      systemPrompt = "You are a portfolio optimization AI for Indian investors. Analyze multi-asset portfolios containing Stocks, ETFs, and Mutual Funds. Apply Modern Portfolio Theory, risk-adjusted return optimization, asset allocation analysis, sector diversification, and volatility estimation. Suggest rebalancing across asset classes (Stocks vs ETFs vs Mutual Funds) for optimal risk-adjusted returns.";
      userPrompt = `Optimize this Indian multi-asset portfolio:

Holdings:
${(portfolio || []).map((h: any) => `${h.symbol} (${h.assetType || 'Stock'}): ${h.quantity} ${h.assetType === 'MF' ? 'units' : 'shares'} @ ₹${h.avgPrice} (Current: ₹${h.currentPrice || h.avgPrice}) — ${h.name || h.symbol}`).join('\n')}

Analyze:
- Portfolio diversification score (across asset classes AND sectors)
- Asset allocation breakdown (Stocks vs ETFs vs Mutual Funds) and whether it's balanced
- Sector concentration risk
- Overall portfolio volatility and risk level
- Sharpe ratio estimation
- Whether the portfolio needs more ETFs/MFs for stability or more stocks for growth

Recommend improvements: suggest adding ETFs for diversification, mutual funds for stability, reducing over-concentrated positions, and rebalancing across asset classes. Use MPT principles.`;

      toolDef = {
        name: "portfolio_optimization",
        description: "Return portfolio optimization analysis",
        parameters: {
          type: "object",
          properties: {
            diversificationScore: { type: "number", description: "0-100" },
            riskScore: { type: "number", description: "0-100 portfolio risk" },
            expectedReturn: { type: "number", description: "Expected annual return %" },
            sharpeRatio: { type: "number" },
            sectorAllocation: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  sector: { type: "string" },
                  allocation: { type: "number" },
                  recommendation: { type: "string", enum: ["Increase", "Maintain", "Reduce"] },
                },
                required: ["sector", "allocation", "recommendation"],
                additionalProperties: false,
              },
            },
            recommendations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  action: { type: "string", enum: ["Buy", "Sell", "Reduce", "Add"] },
                  symbol: { type: "string" },
                  reason: { type: "string" },
                  priority: { type: "string", enum: ["High", "Medium", "Low"] },
                },
                required: ["action", "symbol", "reason", "priority"],
                additionalProperties: false,
              },
            },
            summary: { type: "string" },
          },
          required: ["diversificationScore", "riskScore", "expectedReturn", "sharpeRatio", "sectorAllocation", "recommendations", "summary"],
          additionalProperties: false,
        },
      };
    }

    // ─── SECTOR ANALYSIS ───
    else if (action === "sector_analysis") {
      systemPrompt = "You are a sector-level market analyst for Indian stock markets. Analyze each sector's aggregate performance, momentum, and outlook using constituent stock data. Provide detailed sector-by-sector analysis with predictions.";
      
      const sectorStocks: Record<string, string[]> = {};
      for (const s of (stocks || [])) {
        if (!sectorStocks[s.sector]) sectorStocks[s.sector] = [];
        sectorStocks[s.sector].push(s.symbol);
      }

      const sectorInfo = (marketData?.sectors || []).map((s: any) =>
        `${s.name}: ${s.change > 0 ? '+' : ''}${s.change}% (${s.momentum}) — Stocks: ${(sectorStocks[s.name] || []).join(', ') || 'N/A'}`
      ).join('\n');

      userPrompt = `Analyze all Indian market sectors with aggregate predictions:

Sector Data:
${sectorInfo}

Stock-Level Data:
${stocksSummary}

For each sector, provide: trend (Bullish/Neutral/Bearish), momentum strength, today's change, 1-month and 3-month outlook, top stocks, key drivers, risks, confidence score, and a brief summary.

Also provide an overall market summary paragraph.`;

      toolDef = {
        name: "sector_analysis_results",
        description: "Return sector-level analysis with predictions",
        parameters: {
          type: "object",
          properties: {
            overallSummary: { type: "string", description: "Overall market summary paragraph" },
            sectors: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  sector: { type: "string" },
                  trend: { type: "string", enum: ["Bullish", "Neutral", "Bearish"] },
                  momentum: { type: "string", enum: ["Strong", "Moderate", "Weak"] },
                  changeToday: { type: "number" },
                  outlook1M: { type: "string" },
                  outlook3M: { type: "string" },
                  confidence: { type: "number" },
                  topStocks: { type: "array", items: { type: "string" } },
                  keyDrivers: { type: "array", items: { type: "string" } },
                  risks: { type: "array", items: { type: "string" } },
                  summary: { type: "string" },
                },
                required: ["sector", "trend", "momentum", "changeToday", "outlook1M", "outlook3M", "confidence", "topStocks", "keyDrivers", "risks", "summary"],
                additionalProperties: false,
              },
            },
          },
          required: ["overallSummary", "sectors"],
          additionalProperties: false,
        },
      };
    }

    // ─── INVESTMENT SUGGESTION ───
    else if (action === "invest_suggest") {
      const { budget, riskPreference, investmentMode } = body;
      const modeLabel = investmentMode === "monthly" ? "Monthly SIP" : investmentMode === "hybrid" ? "Hybrid (Lump Sum + SIP)" : "One-time Lump Sum";
      
      systemPrompt = `You are an expert Indian stock market investment advisor. Given a user's budget, existing portfolio holdings, risk preference, investment mode (${modeLabel}), and current market data, suggest the best stocks to invest in. Provide specific share quantities and allocation amounts. Carefully analyze existing holdings to avoid over-concentration and suggest complementary investments. For Monthly SIP mode, suggest monthly allocation amounts. For Hybrid mode, split the budget between a lump sum portion and monthly SIP portion.`;
      
      const holdingsInfo = (portfolio || []).length > 0
        ? `Their existing portfolio (ANALYZE THESE for overlap, concentration risk, and complementary picks):
${(portfolio || []).map((h: any) => `${h.symbol}: ${h.quantity} shares @ ₹${h.avgPrice} (Current: ₹${h.currentPrice || h.avgPrice})`).join('\n')}`
        : 'Empty portfolio (no existing holdings)';

      userPrompt = `A user wants to invest ₹${budget || 0} in the Indian stock market.

Investment Mode: ${modeLabel}
${investmentMode === "monthly" ? "This is a MONTHLY recurring investment (SIP). Suggest stocks suitable for systematic investment plans with monthly allocation amounts." : ""}
${investmentMode === "hybrid" ? "Split the budget: suggest ~60% as one-time lump sum investment and ~40% as monthly SIP. Clearly indicate which suggestions are lump sum vs monthly." : ""}
Risk Preference: ${riskPreference || "Moderate"}

${holdingsInfo}

Available stocks to choose from:
${stocksSummary}

Suggest 3-8 stocks to invest in with the given budget. Consider:
- Diversification with existing holdings (avoid over-concentration, analyze overlap)
- ${investmentMode === "monthly" ? "Stocks suitable for SIP with good long-term CAGR potential" : "Current market momentum and technical signals"}
- Fundamental strength
- Risk-adjusted returns
- Exact allocation amounts that sum to the budget
${(portfolio || []).length > 0 ? "- Provide a brief analysis of how the existing portfolio is positioned and what gaps the new suggestions fill" : ""}

Provide specific buy quantities and reasoning for each pick.`;

      toolDef = {
        name: "investment_suggestions",
        description: "Return investment allocation suggestions",
        parameters: {
          type: "object",
          properties: {
            suggestions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  symbol: { type: "string" },
                  name: { type: "string" },
                  currentPrice: { type: "number" },
                  suggestedShares: { type: "number" },
                  allocationAmount: { type: "number", description: "Amount in INR to allocate" },
                  allocationPercent: { type: "number" },
                  expectedReturn: { type: "string", description: "Expected return range e.g. 12-18%" },
                  timeHorizon: { type: "string" },
                  riskLevel: { type: "string", enum: ["Low", "Medium", "High"] },
                  reasoning: { type: "string" },
                  keyStrengths: { type: "array", items: { type: "string" } },
                },
                required: ["symbol", "name", "currentPrice", "suggestedShares", "allocationAmount", "allocationPercent", "expectedReturn", "timeHorizon", "riskLevel", "reasoning", "keyStrengths"],
                additionalProperties: false,
              },
            },
            strategy: { type: "string", description: "Overall investment strategy summary" },
            holdingsAnalysis: { type: "string", description: "Brief analysis of existing holdings and how new suggestions complement them. Empty string if no holdings." },
            investmentMode: { type: "string", description: "The investment mode: one-time, monthly, or hybrid" },
            totalAllocated: { type: "number" },
            riskProfile: { type: "string" },
          },
          required: ["suggestions", "strategy", "holdingsAnalysis", "investmentMode", "totalAllocated", "riskProfile"],
          additionalProperties: false,
        },
      };
    }

    // ─── AI TOP PICKS (DAILY DYNAMIC) ───
    else if (action === "top_picks") {
      const { market } = body;
      systemPrompt = `You are an objective quantitative research analyst for Indian equity markets (not SEBI-registered; informational research only). Today is ${new Date().toISOString().slice(0, 10)}. Based on REAL current market data provided, identify up to 6 liquid NSE candidates only if verifiable technical and fundamental conditions justify them; if conditions are weak, explicitly return fewer candidates or NO TRADE. Never repeat picks blindly or fabricate accuracy.`;

      userPrompt = `Today's live market data:

NIFTY: ${market?.niftyValue || 'N/A'} (${market?.niftyChangePct > 0 ? '+' : ''}${market?.niftyChangePct || 0}%)
SENSEX: ${market?.sensexValue || 'N/A'} (${market?.sensexChangePct > 0 ? '+' : ''}${market?.sensexChangePct || 0}%)

Sector Performance:
${(market?.sectors || []).map((s: any) => `${s.name}: ${s.change > 0 ? '+' : ''}${s.change}% (${s.momentum})`).join('\n')}

Stock Universe:
${stocksSummary}

Select the TOP 6 stocks to buy today. For each stock:
- Explain WHY it's a top pick TODAY specifically (not generic reasons)
- Reference actual current price, RSI, volume, sector momentum
- Give realistic expected returns based on current conditions
- Assign honest risk levels and AI confidence scores
- Vary picks based on market conditions — if market is bearish, pick defensives; if bullish, pick momentum plays

IMPORTANT: Your picks MUST reflect today's specific market conditions. Do not give the same picks every day.`;

      toolDef = {
        name: "top_picks_results",
        description: "Return today's AI-recommended top stock picks",
        parameters: {
          type: "object",
          properties: {
            picks: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  symbol: { type: "string" },
                  name: { type: "string" },
                  sector: { type: "string" },
                  cmp: { type: "number", description: "Current market price" },
                  changePct: { type: "number", description: "Today's change %" },
                  aiScore: { type: "number", description: "AI confidence 0-100" },
                  riskLevel: { type: "string", enum: ["Low", "Medium", "High"] },
                  expectedReturn1M: { type: "number", description: "Expected 1-month return %" },
                  expectedReturn3M: { type: "number", description: "Expected 3-month return %" },
                  expectedReturn1Y: { type: "number", description: "Expected 1-year return %" },
                  holdingDuration: { type: "string" },
                  reasons: { type: "array", items: { type: "string" }, description: "3-4 specific reasons for today's pick" },
                },
                required: ["symbol", "name", "sector", "cmp", "changePct", "aiScore", "riskLevel", "expectedReturn1M", "expectedReturn3M", "expectedReturn1Y", "holdingDuration", "reasons"],
                additionalProperties: false,
              },
            },
            marketContext: { type: "string", description: "Brief summary of today's market conditions driving these picks" },
            generatedAt: { type: "string", description: "ISO timestamp" },
          },
          required: ["picks", "marketContext", "generatedAt"],
          additionalProperties: false,
        },
      };
    }

    // ─── SMART BUY OPPORTUNITIES ───
    else if (action === "smart_opportunities") {
      const { market } = body;
      systemPrompt = `You are an institutional-grade value investing AI for Indian markets. Today is ${new Date().toISOString().slice(0, 10)}. Your job is to find stocks that are TEMPORARILY UNDERVALUED due to macro panic, sector rotation, or short-term sentiment — NOT fundamentally broken companies. Use RSI, support levels, 52-week range, PE vs sector avg, and fundamental strength to identify genuine opportunities. Consider macro context: wars, rate hikes, FII flows, global crises. Be conservative and honest.`;

      userPrompt = `Market Context:
NIFTY: ${market?.niftyValue || 'N/A'} (${market?.niftyChangePct > 0 ? '+' : ''}${market?.niftyChangePct || 0}%)
SENSEX: ${market?.sensexValue || 'N/A'} (${market?.sensexChangePct > 0 ? '+' : ''}${market?.sensexChangePct || 0}%)

Sectors:
${(market?.sectors || []).map((s: any) => `${s.name}: ${s.change > 0 ? '+' : ''}${s.change}% (${s.momentum})`).join('\n')}

Stock Universe:
${stocksSummary}

Identify 3-6 stocks that are UNDERVALUED right now based on:
1. RSI < 35 (oversold) or near 52-week lows
2. Strong fundamentals (good ROE, low debt, revenue growth)
3. Temporary dip reasons (sector rotation, macro panic, not company failure)
4. High recovery probability based on sector strength improving

For each stock, estimate a FAIR VALUE based on historical averages, PE normalization, and sector benchmarks. If no genuine opportunities exist, return an empty array — do NOT force picks.`;

      toolDef = {
        name: "smart_opportunities_results",
        description: "Return undervalued stock opportunities",
        parameters: {
          type: "object",
          properties: {
            opportunities: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  symbol: { type: "string" },
                  name: { type: "string" },
                  sector: { type: "string" },
                  currentPrice: { type: "number" },
                  fairValue: { type: "number", description: "AI estimated fair value" },
                  undervaluationPct: { type: "number", description: "% below fair value" },
                  expectedReturn1M: { type: "number" },
                  expectedReturn3M: { type: "number" },
                  expectedReturn1Y: { type: "number" },
                  riskLevel: { type: "string", enum: ["Low", "Medium", "High"] },
                  confidence: { type: "number", description: "0-100" },
                  recoveryProbability: { type: "string", enum: ["High", "Moderate", "Low"] },
                  reasoning: { type: "string", description: "Why this is undervalued NOW" },
                  triggers: { type: "array", items: { type: "string" }, description: "e.g. Oversold RSI, Near 52W Low, Sector Recovery" },
                },
                required: ["symbol", "name", "sector", "currentPrice", "fairValue", "undervaluationPct", "expectedReturn1M", "expectedReturn3M", "expectedReturn1Y", "riskLevel", "confidence", "recoveryProbability", "reasoning", "triggers"],
                additionalProperties: false,
              },
            },
            marketCondition: { type: "string", description: "e.g. Correction Phase, Panic Selling, Normal" },
            contextNote: { type: "string", description: "Brief macro context explaining current opportunities" },
          },
          required: ["opportunities", "marketCondition", "contextNote"],
          additionalProperties: false,
        },
      };
    }

    else {
      throw new Error(`Unknown action: ${action}`);
    }

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: [{ type: "function", function: { name: toolDef.name, description: toolDef.description, parameters: toolDef.parameters } }],
        tool_choice: { type: "function", function: { name: toolDef.name } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded, please try again later." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Credits exhausted. Please add funds." }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      throw new Error("AI service unavailable");
    }

    const result = await response.json();
    const toolCall = result.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall?.function?.arguments) throw new Error("No result from AI");

    const parsed = typeof toolCall.function.arguments === "string"
      ? JSON.parse(toolCall.function.arguments)
      : toolCall.function.arguments;

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("market-intelligence error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
