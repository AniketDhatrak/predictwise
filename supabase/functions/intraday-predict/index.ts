import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  getRestrictedCorsHeaders,
  requireSupabaseJwt,
  enforceEdgeRateLimit,
} from "../_shared/security.ts";

interface OHLCV {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

function computeTrueATR(candles: OHLCV[], period = 14): number | null {
  if (candles.length < period + 1) return null;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1];
    trs.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
  }
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
  }
  return Math.round(atr * 100) / 100;
}

function computeSessionVWAP(candles: OHLCV[]): number | null {
  let cumPV = 0;
  let cumV = 0;
  for (const c of candles) {
    if (c.volume > 0) {
      cumPV += ((c.high + c.low + c.close) / 3) * c.volume;
      cumV += c.volume;
    }
  }
  return cumV > 0 ? Math.round((cumPV / cumV) * 100) / 100 : null;
}

serve(async (req) => {
  const corsHeaders = getRestrictedCorsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const auth = await requireSupabaseJwt(req, corsHeaders);
    if (!auth.ok) return auth.response;
    const rateLimited = await enforceEdgeRateLimit(auth.admin, auth.user.id, "intraday-predict", 60, 60, corsHeaders);
    if (rateLimited) return rateLimited;

    const body = await req.json();
    const symbol = String(body?.symbol ?? "").trim().toUpperCase();
    const rawCandles = Array.isArray(body?.candles) ? body.candles : [];

    // Reject close-only or incomplete OHLCV arrays — never fabricate high/low/volume
    const candles: OHLCV[] = [];
    const seenTs = new Set<number>();
    for (const c of rawCandles) {
      const ts = Number(c.timestamp);
      const o = Number(c.open);
      const h = Number(c.high);
      const l = Number(c.low);
      const cl = Number(c.close);
      const v = Number(c.volume);
      if (
        !Number.isFinite(ts) ||
        seenTs.has(ts) ||
        !(o > 0 && h > 0 && l > 0 && cl > 0 && h >= Math.max(o, cl) && l <= Math.min(o, cl) && v >= 0)
      ) {
        continue;
      }
      seenTs.add(ts);
      candles.push({ timestamp: ts, open: o, high: h, low: l, close: cl, volume: v });
    }
    candles.sort((a, b) => a.timestamp - b.timestamp);

    if (!symbol || candles.length < 15) {
      return new Response(
        JSON.stringify({
          decision: "INSUFFICIENT DATA",
          stage: "INVALIDATED / EXPIRED",
          reason:
            "Complete intraday OHLCV candles with valid High, Low, Open, Close, and Volume are required. Close-only approximation is disabled.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const atr14 = computeTrueATR(candles, 14);
    const vwap = computeSessionVWAP(candles);
    if (vwap === null) {
      return new Response(
        JSON.stringify({
          decision: "INSUFFICIENT DATA",
          stage: "INVALIDATED / EXPIRED",
          reason: "Volume is missing across all bars — true Session VWAP cannot be computed.",
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const last = candles[candles.length - 1];
    return new Response(
      JSON.stringify({
        symbol,
        lastPrice: last.close,
        vwap,
        atr14,
        candleCount: candles.length,
        hasCompleteOhlcv: true,
        stage: "SETUP FORMING",
        executable: false,
        note: "Use /api/scanner/run for full 7-strategy confirmation, risk-sizing, and probability reconciliation.",
        evaluatedAt: new Date().toISOString(),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Intraday analysis failed" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
