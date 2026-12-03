import { useState } from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Newspaper,
  RefreshCw,
  Scale,
  ShieldAlert,
  TrendingUp,
  Activity,
} from "lucide-react";
import type {
  AnalystStance,
  MultiAiConsensusReport,
  RiskVerdictLabel,
} from "@/lib/multiAiConsensusEngine";

export interface MultiAiConsensusApiPayload extends MultiAiConsensusReport {
  source?: string;
  delayNotice?: string;
  fetchedAt?: string;
  learningRecordPersisted?: boolean;
}

interface MultiAiConsensusPanelProps {
  data: MultiAiConsensusApiPayload | null;
  isLoading: boolean;
  onRefresh: () => void;
}

function stanceColor(stance: AnalystStance | RiskVerdictLabel | string): string {
  switch (stance) {
    case "BULLISH":
    case "POSITIVE":
    case "BUY":
    case "ACCEPTABLE":
      return "text-emerald-400";
    case "BEARISH":
    case "NEGATIVE":
    case "SHORT":
    case "REJECTED":
    case "NO_TRADE":
      return "text-red-400";
    case "ELEVATED":
    case "WAIT":
    case "MATERIAL_DISAGREEMENT":
      return "text-amber-300";
    default:
      return "text-muted-foreground";
  }
}

export default function MultiAiConsensusPanel({
  data,
  isLoading,
  onRefresh,
}: MultiAiConsensusPanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>("RISK_AI");

  if (isLoading && !data) {
    return (
      <section
        aria-label="Multi-AI Independent Consensus Engine"
        className="rounded-lg border border-border bg-card p-5"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="h-5 w-64 animate-pulse rounded bg-muted/60" />
          <div className="h-7 w-24 animate-pulse rounded bg-muted/60" />
        </div>
        <div className="mt-4 space-y-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded border border-border/50 bg-muted/30" />
          ))}
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <section
        aria-label="Multi-AI Independent Consensus Engine"
        className="rounded-lg border border-border bg-card p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Brain className="h-4 w-4 text-primary" />
              Multi-AI Independent Analysis &amp; Consensus
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Unable to load independent analyst consensus for this stock right now.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-border bg-secondary px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-secondary/80"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      </section>
    );
  }

  const { technicalAi, newsAi, marketAi, patternAi, riskAi, finalDecision, transparency, weightsUsed } =
    data;

  const specialistRows = [
    {
      id: "TECHNICAL_AI",
      label: "Technical AI",
      role: "Candles, Indicators, Trend & S/R",
      icon: Activity,
      verdict: technicalAi.stance,
      scoreLabel: `${technicalAi.directionalScore >= 0 ? "+" : ""}${technicalAi.directionalScore}`,
      confidence: technicalAi.confidence,
      weightPct: Math.round(weightsUsed.technical * 100),
      summary: technicalAi.summary,
      meta: `${technicalAi.providerUsed} · ${technicalAi.modelUsed}`,
      executionMode: technicalAi.executionMode,
      details: [
        `Breakout Prob: ${technicalAi.breakoutProbabilityPct}% · Breakdown Prob: ${technicalAi.breakdownProbabilityPct}%`,
        ...technicalAi.reasons,
      ],
    },
    {
      id: "NEWS_AI",
      label: "News AI",
      role: "Catalysts, Materiality & Priced-In",
      icon: Newspaper,
      verdict: newsAi.impact,
      scoreLabel: `${newsAi.directionalScore >= 0 ? "+" : ""}${newsAi.directionalScore}`,
      confidence: newsAi.confidence,
      weightPct: Math.round(weightsUsed.news * 100),
      summary: newsAi.summary,
      meta: `${newsAi.providerUsed} · ${newsAi.modelUsed}`,
      executionMode: newsAi.executionMode,
      details: [
        `Materiality: ${newsAi.materialityScore}/10 · Expected Impact: ${newsAi.expectedPriceImpactPct >= 0 ? "+" : ""}${newsAi.expectedPriceImpactPct}% · Status: ${newsAi.pricedInStatus.replace(/_/g, " ")} · Reversal Risk: ${newsAi.reversalRisk}`,
        ...newsAi.reasons,
      ],
    },
    {
      id: "MARKET_AI",
      label: "Market AI",
      role: "Index, Sector Strength, RS & VIX",
      icon: TrendingUp,
      verdict: marketAi.stance,
      scoreLabel: `${marketAi.directionalScore >= 0 ? "+" : ""}${marketAi.directionalScore}`,
      confidence: marketAi.confidence,
      weightPct: Math.round(weightsUsed.market * 100),
      summary: marketAi.summary,
      meta: `${marketAi.providerUsed} · ${marketAi.modelUsed}`,
      executionMode: marketAi.executionMode,
      details: [
        `Environment: ${marketAi.riskEnvironment.replace("_", "-")} · Regime: ${marketAi.regimeLabel} · ${marketAi.relativeStrengthLabel}`,
        ...marketAi.reasons,
      ],
    },
    {
      id: "PATTERN_AI",
      label: "Pattern AI",
      role: "Chart Structure & Failure Risk",
      icon: Scale,
      verdict: patternAi.stance,
      scoreLabel: `${patternAi.directionalScore >= 0 ? "+" : ""}${patternAi.directionalScore}`,
      confidence: patternAi.confidence,
      weightPct: Math.round(weightsUsed.pattern * 100),
      summary: patternAi.summary,
      meta: `${patternAi.providerUsed} · ${patternAi.modelUsed}`,
      executionMode: patternAi.executionMode,
      details: [
        `Primary Pattern: ${patternAi.primaryPattern} · Failure Probability: ${patternAi.patternFailureProbabilityPct}% · ${patternAi.historicalMatchNote}`,
        patternAi.expectedOutcome,
        ...patternAi.reasons,
      ],
    },
    {
      id: "RISK_AI",
      label: "Risk AI",
      role: "Opposing Devil's-Advocate Challenger",
      icon: ShieldAlert,
      verdict: riskAi.verdict,
      scoreLabel: `Risk ${riskAi.riskScore}/100`,
      confidence: riskAi.confidence,
      weightPct: null,
      summary: riskAi.summary,
      meta: `${riskAi.providerUsed} · ${riskAi.modelUsed}`,
      executionMode: riskAi.executionMode,
      details: [
        ...riskAi.counterarguments,
        `Alternative Scenario: ${riskAi.alternativeScenario}`,
      ],
    },
  ];

  const isInsufficient = finalDecision.consensus === "INSUFFICIENT_DATA";
  const hasDisagreement = finalDecision.disagreements.length > 0;

  return (
    <section
      aria-label="Multi-AI Independent Consensus Engine"
      className="rounded-lg border border-border bg-card p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-foreground">
            <Brain className="h-4 w-4 text-primary" />
            Multi-AI Independent Analysis &amp; Consensus ({data.symbol})
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            5 independent specialist evaluations aggregated by performance-weighted Final Decision Engine — disagreement lowers confidence transparently.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {transparency.isTrueMultiLlm
              ? `${transparency.distinctLlmModelsUsed.length} Distinct LLMs Active`
              : transparency.llmAnalystCount > 0
                ? `${transparency.llmAnalystCount} LLM + ${transparency.quantitativeAnalystCount} Quant Modules`
                : "5 Deterministic Quant Modules"}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/80 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
            Re-evaluate
          </button>
        </div>
      </div>

      {/* Final Decision Engine Summary Strip */}
      <div
        className={`rounded-md border p-4 ${
          isInsufficient
            ? "border-red-500/40 bg-red-500/10"
            : finalDecision.consensus === "BUY"
              ? "border-emerald-500/30 bg-emerald-500/5"
              : finalDecision.consensus === "SHORT"
                ? "border-red-500/30 bg-red-500/5"
                : "border-amber-500/30 bg-amber-500/5"
        }`}
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-center">
          <div className="md:col-span-6">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Final Decision Engine (Analyst 6)
            </div>
            <div className={`mt-0.5 text-base font-bold ${stanceColor(finalDecision.consensus)}`}>
              {isInsufficient ||
              finalDecision.consensus === "NO_TRADE" ||
              finalDecision.consensus === "WAIT"
                ? finalDecision.statusMessage
                : `${finalDecision.consensus} · ${finalDecision.statusMessage}`}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {finalDecision.qualifiesForTop7
                ? "Qualifies for Top 6–7 intraday shortlist (subject to Groww ₹2,500 / ₹50 risk cap)."
                : finalDecision.top7RejectionReason ?? "Does not qualify for Top 6–7 shortlist."}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 border-t border-border/60 pt-3 font-mono text-xs tabular-nums md:col-span-6 md:border-l md:border-t-0 md:pl-4 md:pt-0">
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Confidence</div>
              <div className="mt-0.5 text-base font-bold text-foreground">
                {finalDecision.confidence}/100
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Agreement</div>
              <div className={`mt-0.5 text-base font-bold ${stanceColor(finalDecision.agreementLevel)}`}>
                {finalDecision.agreementPct}%
              </div>
              <div className="font-sans text-[10px] text-muted-foreground">
                {finalDecision.agreementLevel.replace(/_/g, " ")}
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-muted-foreground">Weighted Score</div>
              <div className="mt-0.5 text-base font-bold text-foreground">
                {finalDecision.weightedDirectionalScore >= 0 ? "+" : ""}
                {finalDecision.weightedDirectionalScore}
              </div>
              <div className="font-sans text-[10px] text-muted-foreground">
                Levels: {finalDecision.priceLevelsValidated ? "OHLCV Valid" : "Rejected"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compact 5-Analyst Consensus Table (Expandable per Specialist) */}
      <div className="overflow-hidden rounded-md border border-border">
        <div className="divide-y divide-border/70">
          {specialistRows.map((row) => {
            const Icon = row.icon;
            const isOpen = expandedId === row.id;
            return (
              <div key={row.id} className="bg-background/40">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedId(isOpen ? null : row.id)}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-muted/30"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">{row.label}</span>
                        <span className="text-[11px] text-muted-foreground">{row.role}</span>
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">{row.summary}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-4 font-mono text-xs tabular-nums">
                    <div className="text-right">
                      <div className={`font-bold ${stanceColor(row.verdict)}`}>{row.verdict}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {row.scoreLabel} · Conf {row.confidence}%
                        {row.weightPct !== null ? ` · Wt ${row.weightPct}%` : " · Veto Gate"}
                      </div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-border/50 bg-muted/15 px-4 py-3 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span className="font-mono">
                        Engine: <strong className="text-foreground">{row.meta}</strong> (
                        {row.executionMode === "LLM_INDEPENDENT"
                          ? "Independent LLM"
                          : "Deterministic Quantitative Module"}
                        )
                      </span>
                    </div>
                    <ul className="space-y-1 text-foreground/90">
                      {row.details.map((d, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Explicit Disagreement & Agreement Breakdown */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-md border border-border/80 bg-background/40 p-3 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            Consensus Reasoning &amp; Agreements
          </div>
          <ul className="space-y-1 text-[11px] text-muted-foreground">
            {finalDecision.reasons.map((r, i) => (
              <li key={i}>• {r}</li>
            ))}
          </ul>
        </div>

        <div
          className={`rounded-md border p-3 text-xs space-y-1.5 ${
            hasDisagreement
              ? "border-amber-500/35 bg-amber-500/5"
              : "border-border/80 bg-background/40"
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <AlertTriangle
              className={`h-3.5 w-3.5 ${hasDisagreement ? "text-amber-300" : "text-muted-foreground"}`}
            />
            Disagreements &amp; Rejected Claims ({finalDecision.disagreements.length})
          </div>
          {hasDisagreement || finalDecision.rejectedClaims.length > 0 ? (
            <ul className="space-y-1 text-[11px] text-foreground/90">
              {finalDecision.disagreements.map((d, i) => (
                <li key={`d-${i}`}>• {d}</li>
              ))}
              {finalDecision.rejectedClaims.map((rc, i) => (
                <li key={`rc-${i}`} className="text-red-300">
                  • Rejected: {rc}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              No material conflict between directional analysts. Risk AI counterarguments remain active above.
            </p>
          )}
        </div>
      </div>

      {/* Honest Model Provenance & Weight Calibration Disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-[11px] text-muted-foreground">
        <span>
          <strong className="text-foreground">Model Provenance:</strong> {transparency.honestyNotice}
        </span>
        <span className="font-mono tabular-nums">{finalDecision.calibrationNote}</span>
      </div>
    </section>
  );
}
