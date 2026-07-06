"use client";

import {
  BadgeDollarSign,
  Check,
  ChevronDown,
  Copy,
  CopyCheck,
  Gauge,
  GitCompareArrows,
  Loader2,
  Menu,
  Play,
  Radar,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
  Zap,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";

const MODELS = ["gpt-4.1-mini", "gpt-4.1-nano", "btl-2"] as const;
const SAMPLE_PROMPT = "Which model should I use for this prompt?";

const SCENES = [
  { label: "Runtime Scan", src: "/runtime-radar-hero.mp4", accent: "Scanning model response" },
  { label: "Proof Capture", src: "/runtime-radar-hero.mp4", accent: "Capturing server headers" },
  { label: "Model Compare", src: "/runtime-radar-hero.mp4", accent: "Comparing runtime evidence" },
  { label: "Agent Awake", src: "/runtime-radar-hero.mp4", accent: "Radar Agent ready" },
] as const;

type AgentState = "idle" | "thinking" | "verified" | "error";
type SceneLabel = (typeof SCENES)[number]["label"];

type RuntimeHeaders = {
  "x-btl-request-id": string | null;
  "x-btl-cache-tier": string | null;
  "x-btl-benchmark-cost": string | null;
  "x-btl-customer-charge": string | null;
  "x-btl-saved": string | null;
  requestId: string | null;
};

type RunResult = {
  output?: string;
  model?: string;
  endpoint?: string;
  latency?: number | null;
  usage?: unknown;
  btlHeaders?: RuntimeHeaders | null;
  responseId?: string | null;
  error?: string;
  providerStatus?: number | null;
};

type CompareResult = {
  results: RunResult[];
  failed?: RunResult[];
  winners?: {
    fastest: string | null;
    cheapest: string | null;
    balanced: string | null;
  };
  error?: string;
  reason?: string;
  endpoint?: string;
  model?: string | null;
  providerStatus?: number | null;
};

type ErrorDetails = {
  message: string;
  endpoint: string;
  model: string;
  providerStatus?: number | null;
};

const emptyHeaders: RuntimeHeaders = {
  "x-btl-request-id": null,
  "x-btl-cache-tier": null,
  "x-btl-benchmark-cost": null,
  "x-btl-customer-charge": null,
  "x-btl-saved": null,
  requestId: null,
};

function runtimeHeaderValue(value: string | null | undefined, fallback = "Waiting") {
  return value ?? fallback;
}

function pricingHeaderValue(value: string | null | undefined) {
  return value ?? "Pricing header unavailable";
}

function usageLabel(usage: unknown) {
  if (!usage || typeof usage !== "object") return "Waiting";
  const record = usage as Record<string, unknown>;
  const total = record.total_tokens ?? record.totalTokens;
  const prompt = record.prompt_tokens ?? record.promptTokens;
  const completion = record.completion_tokens ?? record.completionTokens;

  if (total) return `${total} total`;
  return [prompt && `${prompt} prompt`, completion && `${completion} completion`].filter(Boolean).join(" / ") || "Captured";
}

function shortPreview(value: string | undefined) {
  if (!value) return "No output returned.";
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > 220 ? `${normalized.slice(0, 220)}...` : normalized;
}

function shortRequestId(value: string | null | undefined) {
  if (!value) return "unavailable";
  return value.length > 18 ? `${value.slice(0, 10)}...${value.slice(-6)}` : value;
}

function proofIdentity(result: RunResult | null) {
  const requestId = result?.btlHeaders?.requestId ?? result?.btlHeaders?.["x-btl-request-id"] ?? null;
  if (requestId) return { label: "Request ID", value: requestId, source: "request" as const, note: null };
  if (result?.responseId) {
    return {
      label: "Response ID",
      value: result.responseId,
      source: "response" as const,
      note: "BTL request header unavailable; showing response id.",
    };
  }
  return { label: "Request ID", value: "Request ID header unavailable", source: "unavailable" as const, note: null };
}

function endpointPath(value: string | null | undefined) {
  if (!value) return "/v1/chat/completions";
  try {
    return new URL(value).pathname;
  } catch {
    return value.includes("/v1/chat/completions") ? "/v1/chat/completions" : value;
  }
}

function safeRuntimeError(reason: string | undefined, fallback: string) {
  const message = reason?.trim() || fallback;
  if (message.includes("Missing GATEWAY_API_KEY")) return message;
  if (message.toLowerCase().includes("model unavailable") || message.toLowerCase().includes("model may be unavailable")) {
    return `${message} Try gpt-4.1-mini.`;
  }
  return `Runtime call failed. Reason: ${message}`;
}

function statusCopy(agentState: AgentState) {
  if (agentState === "thinking") return "Calling BTL Runtime... Capturing runtime headers...";
  if (agentState === "verified") return "Runtime proof captured.";
  if (agentState === "error") return "Runtime call failed.";
  return "Radar Agent is listening...";
}

function statusLabel(agentState: AgentState, runtimeStatus: string) {
  if (agentState === "thinking") return runtimeStatus;
  if (agentState === "verified") return "Success";
  if (agentState === "error") return "Error";
  return "Idle";
}

function formatValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "Waiting";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function CopyButton({
  label,
  value,
  onCopy,
  disabled = false,
}: {
  label: string;
  value: string;
  onCopy: (label: string, value: string) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onCopy(label, value)}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-2 rounded-md border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-300/40 hover:bg-cyan-400/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
    >
      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      Copy
    </button>
  );
}

function TypingDots() {
  return (
    <span className="typing-dots" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

const ParticleField = memo(function ParticleField() {
  return (
    <div className="particle-field" aria-hidden="true">
      {Array.from({ length: 10 }).map((_, index) => (
        <span key={index} style={{ "--i": index } as CSSProperties} />
      ))}
    </div>
  );
});

const VideoStack = memo(function VideoStack({ activeScene }: { activeScene: SceneLabel }) {
  const scene = SCENES.find((item) => item.label === activeScene) ?? SCENES[0];

  return (
    <div className="hero-video-stack" aria-hidden="true">
      <video key={scene.label} className="hero-video active" autoPlay muted loop playsInline preload="metadata">
        <source src={scene.src} type="video/mp4" />
      </video>
    </div>
  );
});

function ProofChip({
  icon: Icon,
  label,
  value,
  tone = "cyan",
}: {
  icon: typeof Gauge;
  label: string;
  value: unknown;
  tone?: "cyan" | "gold" | "green";
}) {
  const toneClass =
    tone === "green" ? "text-emerald-100 border-emerald-300/20" : tone === "gold" ? "text-amber-100 border-amber-300/20" : "text-cyan-100 border-cyan-300/20";

  return (
    <div className={`proof-chip ${toneClass}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="text-slate-500">{label}</span>
      <strong>{formatValue(value)}</strong>
    </div>
  );
}

function RuntimeProofModal({
  isOpen,
  onClose,
  result,
  copiedLabel,
  onCopy,
}: {
  isOpen: boolean;
  onClose: () => void;
  result: RunResult | null;
  copiedLabel: string | null;
  onCopy: (label: string, value: string) => void;
}) {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [isClosing, setIsClosing] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const headers = useMemo(() => result?.btlHeaders ?? emptyHeaders, [result]);
  const endpoint = result?.endpoint ?? "https://api.badtheorylabs.com/v1/chat/completions";
  const route = "app/api/run/route.ts";
  const hasRuntimeProof = Boolean(result);
  const identity = proofIdentity(result);
  const canCopyIdentity = hasRuntimeProof && identity.source !== "unavailable";
  const proof = useMemo(
    () => ({
      verified: Boolean(result?.btlHeaders),
      endpoint,
      route,
      upstreamEndpoint: result?.endpoint ?? null,
      model: result?.model ?? "No model executed yet",
      latencyMs: result?.latency ?? null,
      usage: result?.usage ?? null,
      apiKeyHandling: "Server-side only. Never exposed to browser JavaScript.",
      btlHeaders: headers,
      responseId: result?.responseId ?? null,
    }),
    [endpoint, headers, result],
  );
  const proofJson = JSON.stringify(proof, null, 2);
  const detailRows = [
    ["API key handling", "Server-side only"],
    ["Benchmark cost", pricingHeaderValue(headers["x-btl-benchmark-cost"])],
    ["Usage tokens", usageLabel(result?.usage)],
  ];

  const requestClose = useCallback(() => {
    if (isClosing) return;

    setIsClosing(true);
    window.setTimeout(() => {
      setShouldRender(false);
      onClose();
    }, 180);
  }, [isClosing, onClose]);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      setIsClosing(false);
      setShowRawJson(false);
      return;
    }

    if (!shouldRender) return;

    setIsClosing(true);
    const closeTimer = window.setTimeout(() => setShouldRender(false), 180);
    return () => window.clearTimeout(closeTimer);
  }, [isOpen, shouldRender]);

  useEffect(() => {
    if (!shouldRender) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") requestClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [requestClose, shouldRender]);

  if (!shouldRender) return null;

  return (
    <div
      className={`proof-modal fixed inset-0 z-50 flex items-stretch justify-center bg-slate-950/78 p-3 backdrop-blur-md sm:p-5 lg:justify-end ${
        isClosing ? "closing" : ""
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="runtime-proof-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div className={`proof-modal-panel liquid-glass relative flex h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg ${isClosing ? "closing" : ""}`}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/80 to-transparent" />
        <div className="proof-modal-hero flex items-start justify-between gap-4 border-b border-white/10 p-4 sm:p-5">
          <div>
            <div className="mb-3 inline-flex w-fit items-center gap-2 rounded-md border border-emerald-200/35 bg-emerald-300/12 px-3 py-1.5 text-xs font-black uppercase tracking-[0.12em] text-emerald-50">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              BTL Runtime Verified
            </div>
            <h2 id="runtime-proof-title" className="text-2xl font-semibold text-white">
              Runtime Proof Package
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 transition hover:border-cyan-200/40 hover:bg-cyan-300/10 hover:text-white"
            aria-label="Close runtime proof package"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {!hasRuntimeProof ? (
            <div className="mb-5 rounded-lg border border-amber-300/20 bg-amber-300/10 p-4 text-sm font-semibold leading-6 text-amber-50">
              No runtime call yet. Click ASK THE AGENT and run a BTL test to generate proof.
            </div>
          ) : null}

          <div className="proof-id-card mb-4">
            <div>
              <div className="proof-id-label">{identity.source === "response" ? "Response ID fallback" : "BTL Request ID"}</div>
              <div className="proof-id-value">{identity.value}</div>
              {identity.source === "response" ? <p>BTL request header unavailable; showing response id.</p> : null}
            </div>
            <CopyButton label="request / response ID" value={identity.value} onCopy={onCopy} disabled={!canCopyIdentity} />
          </div>

          <div className="proof-metric-grid mb-5">
            <div>
              <span>Latency</span>
              <strong>{result?.latency ? `${result.latency} ms` : "Waiting"}</strong>
            </div>
            <div>
              <span>Cache</span>
              <strong>{runtimeHeaderValue(headers["x-btl-cache-tier"])}</strong>
            </div>
            <div>
              <span>Charge</span>
              <strong>{pricingHeaderValue(headers["x-btl-customer-charge"])}</strong>
            </div>
            <div>
              <span>Saved</span>
              <strong>{pricingHeaderValue(headers["x-btl-saved"])}</strong>
            </div>
          </div>

          <div className="mb-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-cyan-200/15 bg-white/[0.035] p-3">
              <div className="text-xs uppercase tracking-[0.14em] text-slate-500">Endpoint</div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="break-all font-mono text-sm text-amber-100">{endpointPath(endpoint)}</div>
                <CopyButton label="endpoint" value={endpoint} onCopy={onCopy} />
              </div>
            </div>
            <div className="rounded-lg border border-cyan-200/15 bg-white/[0.035] p-3">
              <div className="text-xs uppercase tracking-[0.14em] text-slate-500">Route</div>
              <div className="mt-2 font-mono text-sm text-cyan-100">{route}</div>
              <div className="mt-2 text-xs font-semibold leading-5 text-slate-400">Server-side key handling only.</div>
            </div>
          </div>

          <div className="proof-trail mb-5">
            {detailRows.map(([label, value]) => (
              <div key={label}>
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</div>
                <div className="break-words font-mono text-sm text-slate-100">{value}</div>
              </div>
            ))}
          </div>

          <div className="mb-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-100">
              <Terminal className="h-4 w-4" aria-hidden="true" />
              Raw proof JSON
            </div>
            <div className="flex items-center gap-3">
              {copiedLabel ? <div className="text-xs font-semibold text-emerald-100">Copied {copiedLabel}</div> : null}
              <button
                type="button"
                onClick={() => setShowRawJson((current) => !current)}
                disabled={!hasRuntimeProof}
                className="inline-flex items-center justify-center gap-2 rounded-md border border-cyan-300/20 bg-cyan-300/10 px-3 py-2 text-xs font-bold text-cyan-50 transition hover:border-cyan-200/50 hover:bg-cyan-300/15 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {showRawJson ? "Hide raw JSON" : "Show raw JSON"}
              </button>
              <CopyButton label="raw proof JSON" value={proofJson} onCopy={onCopy} disabled={!hasRuntimeProof} />
            </div>
          </div>

          {showRawJson ? (
            <pre className="max-h-[34vh] min-h-44 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-cyan-200/15 bg-black/42 p-4 font-mono text-xs leading-6 text-slate-300 shadow-inner sm:max-h-[42vh]">
              {proofJson}
            </pre>
          ) : (
            <div className="rounded-lg border border-cyan-200/15 bg-black/28 p-4 text-sm leading-6 text-slate-400">
              {hasRuntimeProof
                ? "Raw proof JSON is collapsed by default."
                : "Click ASK THE AGENT and run a BTL test to populate the raw proof JSON."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CompareSummary({ compareResult }: { compareResult: CompareResult }) {
  const results = compareResult.results ?? [];
  const successfulResults = results.filter((item) => !item.error);
  const failedResults = results.filter((item) => item.error);
  const winnerDetails = {
    fastest: results.find((item) => item.model === compareResult.winners?.fastest),
    cheapest: results.find((item) => item.model === compareResult.winners?.cheapest),
    balanced: results.find((item) => item.model === compareResult.winners?.balanced),
  };
  const cards = [
    ["Fastest model", compareResult.winners?.fastest, winnerDetails.fastest],
    ["Cheapest model", compareResult.winners?.cheapest, winnerDetails.cheapest],
    ["Best balanced model", compareResult.winners?.balanced, winnerDetails.balanced],
  ] as const;

  return (
    <div className="comparison-float liquid-glass">
      <div className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-cyan-100">
        <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
        Model comparison captured
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {cards.map(([title, model, result]) => (
          <div key={title} className="compare-orb-card">
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{title}</div>
            <div className="mt-2 truncate text-base font-semibold text-white">{model ?? "Unavailable"}</div>
            <div className="mt-2 grid gap-1 font-mono text-xs text-slate-300">
              <span>{result?.latency ? `${result.latency} ms` : "Latency unavailable"}</span>
              <span>{pricingHeaderValue(result?.btlHeaders?.["x-btl-customer-charge"])}</span>
            </div>
          </div>
        ))}
      </div>
      {failedResults.length > 0 ? (
        <div className="mt-3 grid gap-2">
          {failedResults.map((item) => (
            <div key={`${item.model ?? "unknown"}-${item.error}`} className="failed-model-card">
              <strong>Model failed: {item.model ?? "unknown"}</strong>
              <span>Reason: {item.error ?? "Unknown model error."}</span>
            </div>
          ))}
        </div>
      ) : null}
      <details className="mt-3 group">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold text-amber-100 transition hover:text-white">
          Expand comparison details
          <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="compare-detail-list mt-3">
          {successfulResults.map((item) => {
            const normalizedOutput = (item.output ?? "").replace(/\s+/g, " ").trim();
            const isLongOutput = normalizedOutput.length > 220;

            return (
              <div key={item.model ?? item.output} className="compare-detail-card">
                <div className="compare-detail-head">
                  <strong>{item.model ?? "Completed call"}</strong>
                  <span>{item.latency ? `${item.latency} ms` : "latency unavailable"}</span>
                </div>
                <div className="compare-detail-metrics">
                  <span>Charge: {pricingHeaderValue(item.btlHeaders?.["x-btl-customer-charge"])}</span>
                  <span>Saved: {pricingHeaderValue(item.btlHeaders?.["x-btl-saved"])}</span>
                </div>
                <p className="compare-output-preview mt-2 text-sm leading-6 text-slate-400">{shortPreview(item.output)}</p>
                {isLongOutput ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer list-none text-xs font-bold text-cyan-100 hover:text-white">View full output</summary>
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-white/10 bg-black/30 p-3 text-xs leading-5 text-slate-300">
                      {item.output}
                    </pre>
                  </details>
                ) : null}
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<(typeof MODELS)[number]>("gpt-4.1-mini");
  const [selectedModels, setSelectedModels] = useState<string[]>(["gpt-4.1-mini", "gpt-4.1-nano"]);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [compareResult, setCompareResult] = useState<CompareResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isComparing, setIsComparing] = useState(false);
  const [agentState, setAgentState] = useState<AgentState>("idle");
  const [runtimeStatus, setRuntimeStatus] = useState("Idle");
  const [userBubble, setUserBubble] = useState(SAMPLE_PROMPT);
  const [assistantBubble, setAssistantBubble] = useState("Ready to inspect runtime proof...");
  const [error, setError] = useState<ErrorDetails | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [isProofOpen, setIsProofOpen] = useState(false);
  const [isAgentOpen, setIsAgentOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activeScene, setActiveScene] = useState<SceneLabel>("Runtime Scan");
  const [isTransitioning, setIsTransitioning] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const headers = runResult?.btlHeaders ?? emptyHeaders;
  const hasPrompt = prompt.trim().length > 0;
  const isBusy = isRunning || isComparing;
  const activeSceneMeta = SCENES.find((scene) => scene.label === activeScene) ?? SCENES[0];
  const previewRows = [
    ["Endpoint", endpointPath(runResult?.endpoint)],
    ["Latency", runResult?.latency ? `${runResult.latency} ms` : "Pending"],
    ["Cache", runtimeHeaderValue(headers["x-btl-cache-tier"], "Pending")],
    ["Saved", pricingHeaderValue(headers["x-btl-saved"])],
    ["Charge", pricingHeaderValue(headers["x-btl-customer-charge"])],
  ];
  const proofChips = [
    { label: "latency", value: runResult?.latency ? `${runResult.latency} ms` : null, icon: Gauge, tone: "cyan" as const },
    { label: "cache tier", value: headers["x-btl-cache-tier"], icon: Zap, tone: "gold" as const },
    { label: "customer charge", value: headers["x-btl-customer-charge"], icon: BadgeDollarSign, tone: "green" as const },
    { label: "saved amount", value: headers["x-btl-saved"], icon: ShieldCheck, tone: "gold" as const },
    { label: "request / response ID", value: shortRequestId(runResult ? proofIdentity(runResult).value : null), icon: CopyCheck, tone: "cyan" as const },
  ];

  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;

    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 112)}px`;
  }, [prompt]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    if (isAgentOpen || isMobileMenuOpen) {
      document.body.style.overflow = "hidden";
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setIsMobileMenuOpen(false);
      if (!isBusy) setIsAgentOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isAgentOpen, isBusy, isMobileMenuOpen]);

  function openAgent() {
    setIsMobileMenuOpen(false);
    setIsAgentOpen(true);
  }

  function closeAgent() {
    if (isBusy) return;
    setIsAgentOpen(false);
  }

  function changeScene(nextScene: SceneLabel) {
    if (nextScene === activeScene || isTransitioning) return;
    setIsTransitioning(true);
    setActiveScene(nextScene);
    window.setTimeout(() => setIsTransitioning(false), 1000);
  }

  async function runPrompt() {
    const nextPrompt = prompt.trim();
    if (!nextPrompt) {
      setError({
        message: "Ask Radar Agent to test a prompt first.",
        endpoint: "/v1/chat/completions",
        model,
        providerStatus: null,
      });
      setAgentState("error");
      return;
    }

    setIsRunning(true);
    setError(null);
    setCompareResult(null);
    setAgentState("thinking");
    setRuntimeStatus("Calling BTL Runtime...");
    setUserBubble(nextPrompt);
    setAssistantBubble("Calling BTL Runtime...");
    window.setTimeout(() => setRuntimeStatus("Capturing runtime headers..."), 520);

    try {
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: nextPrompt, model }),
      });
      const data = (await response.json().catch(() => ({ error: "Local API route returned an unreadable response." }))) as RunResult;

      if (!response.ok) {
        const message = safeRuntimeError(data.error, `BTL Runtime request failed with status ${response.status}.`);
        setError({
          message,
          endpoint: endpointPath(data.endpoint),
          model: data.model ?? model,
          providerStatus: data.providerStatus ?? response.status,
        });
        setAssistantBubble(message);
        setRuntimeStatus("Runtime call failed.");
        setAgentState("error");
        return;
      }

      setRunResult(data);
      setAssistantBubble(data.output ?? "BTL Runtime returned an empty output.");
      setRuntimeStatus("Runtime proof captured.");
      setAgentState("verified");
    } catch (caught) {
      const message = safeRuntimeError(
        caught instanceof Error ? caught.message : undefined,
        "Network error while calling the local API route.",
      );
      setError({ message, endpoint: "/v1/chat/completions", model, providerStatus: null });
      setAssistantBubble(message);
      setRuntimeStatus("Runtime call failed.");
      setAgentState("error");
    } finally {
      setIsRunning(false);
    }
  }

  async function compareModels() {
    const nextPrompt = prompt.trim();
    if (!nextPrompt) {
      setError({
        message: "Ask Radar Agent to test a prompt before comparing models.",
        endpoint: "/v1/chat/completions",
        model: selectedModels.join(", "),
        providerStatus: null,
      });
      setAgentState("error");
      return;
    }

    if (selectedModels.length < 2) {
      setError({
        message: "Select at least two models for Compare Mode.",
        endpoint: "/v1/chat/completions",
        model: selectedModels.join(", "),
        providerStatus: null,
      });
      setAgentState("error");
      return;
    }

    setIsComparing(true);
    setError(null);
    setAgentState("thinking");
    setRuntimeStatus("Calling BTL Runtime...");
    setUserBubble(nextPrompt);
    setAssistantBubble("Running one BTL call per selected model...");
    window.setTimeout(() => setRuntimeStatus("Capturing runtime headers..."), 520);

    try {
      const response = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: nextPrompt, models: selectedModels }),
      });
      const data = (await response.json().catch(() => ({ error: "Local API route returned an unreadable response.", results: [] }))) as CompareResult;

      if (!response.ok) {
        const message = safeRuntimeError(data.reason ?? data.error, `Model comparison failed with status ${response.status}.`);
        setError({
          message,
          endpoint: endpointPath(data.endpoint),
          model: data.model ?? selectedModels.join(", "),
          providerStatus: data.providerStatus ?? response.status,
        });
        setAssistantBubble(message);
        setRuntimeStatus("Runtime call failed.");
        setAgentState("error");
        return;
      }

      setCompareResult(data);
      setRunResult(data.results.find((item) => !item.error) ?? null);
      setRuntimeStatus("Runtime proof captured.");
      setAgentState("verified");
      setAssistantBubble(
        data.failed && data.failed.length > 0
          ? "Comparison complete with partial failures. Successful model results are still available."
          : "Comparison complete. Fastest, cheapest, and balanced winners are ready.",
      );
    } catch (caught) {
      const message = safeRuntimeError(caught instanceof Error ? caught.message : undefined, "Network error while comparing models.");
      setError({ message, endpoint: "/v1/chat/completions", model: selectedModels.join(", "), providerStatus: null });
      setAssistantBubble(message);
      setRuntimeStatus("Runtime call failed.");
      setAgentState("error");
    } finally {
      setIsComparing(false);
    }
  }

  function toggleModel(nextModel: string) {
    setSelectedModels((current) =>
      current.includes(nextModel) ? current.filter((item) => item !== nextModel) : [...current, nextModel],
    );
  }

  async function copyValue(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedLabel(label);
      window.setTimeout(() => setCopiedLabel(null), 1600);
    } catch {
      setCopiedLabel("copy unavailable");
    }
  }

  const navItems = ["Overview", "Proof", "Compare", "Submission"];

  return (
    <main className="min-h-screen bg-[#020612] text-white">
      <section id="overview" className="landing-hero relative min-h-screen w-full overflow-hidden bg-[#020611]">
        <VideoStack activeScene={activeScene} />
        <div className="hero-fallback" aria-hidden="true" />
        <div className="hero-black-overlay" aria-hidden="true" />
        <div className="hero-blue-glow" aria-hidden="true" />
        <div className="hero-vignette" aria-hidden="true" />
        <div className="agent-grid" aria-hidden="true" />
        <div className="landing-radar-lines" aria-hidden="true" />
        <div className="data-wave" aria-hidden="true" />
        <ParticleField />

        <header className="landing-nav relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="liquid-glass nav-pill flex min-w-0 items-center gap-3 rounded-full px-3 py-2">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-cyan-300/25 bg-slate-950/70 text-cyan-100 shadow-[0_0_34px_rgba(34,211,238,0.18)]">
              <Radar className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 pr-2">
              <div className="text-sm font-semibold text-white">Runtime Radar</div>
              <div className="text-xs text-slate-400">BTL Runtime control tower</div>
            </div>
          </div>

          <nav className="liquid-glass nav-center hidden items-center gap-1 rounded-full px-2 py-2 lg:flex" aria-label="Primary navigation">
            {navItems.map((item) => (
              <a key={item} href={item === "Overview" ? "#overview" : item === "Submission" ? "#submission" : `#${item.toLowerCase()}`}>
                {item}
              </a>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <button type="button" onClick={openAgent} className="nav-agent-button">
              ASK THE AGENT
            </button>
          </div>

          <button
            type="button"
            className="liquid-glass mobile-menu-button md:hidden"
            aria-label="Open mobile menu"
            onClick={() => setIsMobileMenuOpen(true)}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className={`mobile-menu ${isMobileMenuOpen ? "open" : ""}`} aria-hidden={!isMobileMenuOpen}>
          <div className="mobile-menu-panel liquid-glass">
            <button type="button" aria-label="Close mobile menu" onClick={() => setIsMobileMenuOpen(false)}>
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            {navItems.map((item, index) => (
              <a
                key={item}
                href={item === "Overview" ? "#overview" : item === "Submission" ? "#submission" : `#${item.toLowerCase()}`}
                style={{ "--stagger": index } as CSSProperties}
                onClick={() => setIsMobileMenuOpen(false)}
              >
                {item}
              </a>
            ))}
            <button type="button" style={{ "--stagger": navItems.length } as CSSProperties} onClick={openAgent}>
              ASK THE AGENT
            </button>
          </div>
        </div>

        <div className="landing-hero-inner relative z-10 mx-auto grid min-h-[calc(100vh-5rem)] w-full max-w-7xl items-center gap-10 px-4 pb-28 pt-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(380px,520px)] lg:px-8 lg:pb-28">
          <div className="hero-copy">
            <div className="status-badge">
              <span className="status-pulse idle" />
              BTL Runtime Hackathon Build
            </div>
            <h1>
              <span>Model verdicts</span>
              <span className="hero-title-gradient">you can verify.</span>
            </h1>
            <p>
              Runtime Radar turns every BTL Runtime call into visible proof: output, latency, cache tier, benchmark cost,
              customer charge, saved amount, and request ID.
            </p>
            <div className="landing-actions">
              <button type="button" onClick={openAgent} className="hero-agent-button">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
                ASK THE AGENT
              </button>
              <button type="button" onClick={() => setIsProofOpen(true)} className="hero-proof-button liquid-glass">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                View Runtime Proof
              </button>
            </div>
            <div className="proof-line">
              <Server className="h-4 w-4" aria-hidden="true" />
              Powered by BTL Runtime · /v1/chat/completions · Server-side key handling
            </div>
          </div>

          <aside className="runtime-preview-card liquid-glass" aria-label="Live Runtime Signal">
            <div className="mini-radar" aria-hidden="true">
              <span className="mini-radar-beam" />
              <span className="mini-radar-dot mini-radar-dot-one" />
              <span className="mini-radar-dot mini-radar-dot-two" />
              <span className="mini-radar-dot mini-radar-dot-three" />
            </div>
            <div className="preview-card-top">
              <div>
                <span>{activeSceneMeta.accent}</span>
                <h2>Live Runtime Signal</h2>
              </div>
              <div className="preview-status">
                <span />
                {runResult ? "Verified" : "Waiting"}
              </div>
            </div>
            <div className="preview-rows">
              {previewRows.map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <div className="preview-badges">
              <span>API key hidden</span>
              <span>Server-side BTL gateway</span>
            </div>
          </aside>
        </div>

        <div className="scene-switcher liquid-glass" aria-label="Hero scene switcher">
          {SCENES.map((scene) => (
            <button
              key={scene.label}
              type="button"
              className={activeScene === scene.label ? "active" : ""}
              onClick={() => changeScene(scene.label)}
              disabled={isTransitioning && activeScene !== scene.label}
            >
              {scene.label}
            </button>
          ))}
        </div>

      </section>

      {isAgentOpen ? (
      <div className="agent-overlay fixed inset-0 z-[100] overflow-hidden bg-slate-950/92 open" role="dialog" aria-modal="true" aria-labelledby="agent-overlay-title">
        <section id="agent-console" className="agent-console agent-console-overlay relative min-h-screen overflow-hidden">
          <div className="hero-black-overlay" aria-hidden="true" />
          <div className="hero-blue-glow" aria-hidden="true" />
          <div className="agent-grid" aria-hidden="true" />
          <div className="radar-aurora" aria-hidden="true" />

          <header className="agent-topbar relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
            <div className="liquid-glass nav-pill flex min-w-0 items-center gap-3 rounded-full px-3 py-2">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-cyan-300/25 bg-slate-950/70 text-cyan-100">
                <Radar className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 pr-2">
                <div className="text-sm font-semibold text-white">Runtime Radar</div>
                <div className="text-xs text-slate-400">Radar Agent online</div>
              </div>
            </div>
            <button type="button" onClick={closeAgent} disabled={isBusy} className="close-agent-button liquid-glass">
              <X className="h-4 w-4" aria-hidden="true" />
              Close Agent
            </button>
          </header>

          <div className="agent-shell relative z-10 mx-auto grid w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="agent-stage grid gap-6 lg:grid-cols-[0.78fr_1.22fr]">
              <div className="agent-zone">
                <div className={`agent-orb-shell ${agentState}`}>
                  <div className="agent-orb-glow" />
                  <div className="agent-orb">
                    <span className="radar-sweep" />
                    <span className="orbit-dot orbit-dot-one" />
                    <span className="orbit-dot orbit-dot-two" />
                    <span className="orbit-dot orbit-dot-three" />
                    <div className="agent-core">
                      <span>R</span>
                    </div>
                  </div>
                </div>
                <div className="agent-copy">
                  <h1 id="agent-overlay-title">
                    <span>Ask the runtime.</span>
                    <span>Verify the verdict.</span>
                  </h1>
                </div>

                <div className="relative mt-9 flex flex-col items-center gap-5 sm:items-start">
                  <div className="agent-thought liquid-glass">
                    Ready to inspect runtime proof...
                    {agentState === "thinking" ? <TypingDots /> : null}
                  </div>
                  <div className="agent-status-card liquid-glass">
                    <div className="flex items-center gap-2">
                      <span className={`status-pulse ${agentState}`} />
                      <span>{statusLabel(agentState, runtimeStatus)}</span>
                    </div>
                    <strong>{statusCopy(agentState)}</strong>
                  </div>
                </div>
              </div>

              <div className="conversation-zone">
                <div className="conversation-scroll liquid-glass">
                <div className="message-bubble user-bubble liquid-glass">
                  <span>User</span>
                  <p>{userBubble}</p>
                </div>

                <div className={`message-bubble agent-bubble liquid-glass ${agentState}`}>
                  <span>Radar Agent</span>
                  <p>{assistantBubble}</p>
                  {isBusy ? <TypingDots /> : null}
                </div>

                {error ? (
                  <div className="error-strip">
                    <X className="h-4 w-4" aria-hidden="true" />
                    <div>
                      <strong>{error.message}</strong>
                      <span>
                        Endpoint: {error.endpoint} · Model: {error.model}
                        {error.providerStatus ? ` · Provider status: ${error.providerStatus}` : ""}
                      </span>
                    </div>
                  </div>
                ) : null}

                {runResult ? (
                  <div className="runtime-result-panel liquid-glass">
                    <div className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-cyan-100">
                      <CopyCheck className="h-4 w-4" aria-hidden="true" />
                      Server-captured proof
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                      {proofChips.map((chip) => (
                        <ProofChip key={chip.label} {...chip} />
                      ))}
                    </div>
                    <p className="mt-4 text-sm leading-6 text-slate-400">
                      This verdict was generated through BTL Runtime and verified with server-captured metadata.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsProofOpen(true)}
                      className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg border border-cyan-300/25 bg-cyan-400/10 px-4 py-3 text-sm font-black text-cyan-50 transition hover:border-cyan-200/55 hover:bg-cyan-300/15"
                    >
                      View Runtime Proof Package
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}

                {compareResult?.winners ? <CompareSummary compareResult={compareResult} /> : null}
                </div>
              </div>
            </div>

            <form
              className="command-bar liquid-glass"
              onSubmit={(event) => {
                event.preventDefault();
                void runPrompt();
              }}
            >
              <div className="command-meta">
                <span>Powered by BTL Runtime · /v1/chat/completions</span>
                <span>{statusLabel(agentState, runtimeStatus)}</span>
              </div>
              <div className="command-input-row">
                <textarea
                  value={prompt}
                  ref={inputRef}
                  onChange={(event) => setPrompt(event.target.value)}
                  placeholder="Ask Radar Agent to test a prompt..."
                  rows={1}
                  className={`command-input ${prompt.length > 160 ? "long" : ""}`}
                />
              </div>
              <div className="command-row">
                <select
                  value={model}
                  onChange={(event) => setModel(event.target.value as (typeof MODELS)[number])}
                  className="command-select"
                  aria-label="Model"
                >
                  {MODELS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
                <button type="submit" disabled={isBusy || !hasPrompt} className="command-button primary">
                  {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  Run BTL Test
                </button>
                <button type="button" onClick={compareModels} disabled={isBusy || !hasPrompt} className="command-button secondary">
                  {isComparing ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitCompareArrows className="h-4 w-4" />}
                  Compare
                </button>
                <button type="button" onClick={() => setIsProofOpen(true)} className="command-button proof">
                  <ShieldCheck className="h-4 w-4" />
                  View Runtime Proof Package
                </button>
              </div>
              <div className="model-toggles" aria-label="Models selected for Compare">
                {MODELS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleModel(item)}
                    className={selectedModels.includes(item) ? "selected" : ""}
                    aria-pressed={selectedModels.includes(item)}
                  >
                    {selectedModels.includes(item) ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                    {item}
                  </button>
                ))}
              </div>
            </form>
          </div>
        </section>
      </div>
      ) : null}

      <section id="proof" className="how-it-works">
        <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
          <div>
            <h2>How Radar Agent verifies a verdict</h2>
            <p>
              Each request enters your server route, calls BTL Runtime from the backend, and returns the response with
              metadata captured outside browser JavaScript.
            </p>
          </div>
          <div className="process-line">
            {[
              ["1", "Prompt enters Radar Agent"],
              ["2", "Server route calls BTL Runtime"],
              ["3", "Headers and cost data are captured"],
              ["4", "Proof package becomes available"],
            ].map(([step, text]) => (
              <div key={step} className="liquid-glass">
                <span>{step}</span>
                <strong>{text}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="compare" className="submission-band">
        <div className="mx-auto grid w-full max-w-7xl gap-5 px-4 py-14 sm:px-6 lg:grid-cols-4 lg:px-8">
          {["BTL Runtime call", "Server-side proof", "Model comparison", "Submission-ready package"].map((item) => (
            <div key={item} className="liquid-glass submission-stat">
              <span />
              {item}
            </div>
          ))}
        </div>
      </section>

      <footer id="submission" className="border-t border-white/10 bg-[#020612] px-4 py-8 text-sm text-slate-500 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <div className="font-semibold text-white">Runtime Radar</div>
            <div>Radar Agent Mode / server-side BTL Runtime calls / proof hidden until requested.</div>
          </div>
          <button type="button" onClick={openAgent} className="footer-agent-button">
            ASK THE AGENT
          </button>
        </div>
      </footer>

      <RuntimeProofModal
        isOpen={isProofOpen}
        onClose={() => setIsProofOpen(false)}
        result={runResult}
        copiedLabel={copiedLabel}
        onCopy={copyValue}
      />
    </main>
  );
}
