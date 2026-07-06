import { NextResponse } from "next/server";
import { runBtlCompletion } from "@/lib/btl";

const ALLOWED_MODELS = new Set(["btl-2", "gpt-4.1-mini", "gpt-4.1-nano"]);

type CompareRequest = {
  prompt?: unknown;
  models?: unknown;
};

type CompareSuccess = Awaited<ReturnType<typeof runBtlCompletion>> & {
  ok: true;
};

function toFiniteNumber(value: string | null | undefined) {
  if (!value) return null;
  const parsed = Number(value.replace(/[$,]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function pickFastest(results: CompareSuccess[]) {
  return results.reduce((winner, item) => (item.body.latency < winner.body.latency ? item : winner), results[0]);
}

function pickCheapest(results: CompareSuccess[]) {
  const pricedResults = results.filter((item) => toFiniteNumber(item.body.btlHeaders?.["x-btl-customer-charge"]) !== null);
  if (pricedResults.length === 0) return null;

  return pricedResults.reduce((winner, item) => {
    const itemCharge = toFiniteNumber(item.body.btlHeaders?.["x-btl-customer-charge"]) ?? Number.POSITIVE_INFINITY;
    const winnerCharge = toFiniteNumber(winner.body.btlHeaders?.["x-btl-customer-charge"]) ?? Number.POSITIVE_INFINITY;
    return itemCharge < winnerCharge ? item : winner;
  }, pricedResults[0]);
}

function pickBalanced(results: CompareSuccess[]) {
  const scoredResults = results.filter((item) => toFiniteNumber(item.body.btlHeaders?.["x-btl-customer-charge"]) !== null);
  const candidates = scoredResults.length > 0 ? scoredResults : results;
  const latencies = candidates.map((item) => item.body.latency).filter(Number.isFinite);
  const charges = candidates
    .map((item) => toFiniteNumber(item.body.btlHeaders?.["x-btl-customer-charge"]))
    .filter((value): value is number => value !== null);
  const maxLatency = Math.max(...latencies, 1);
  const maxCharge = charges.length > 0 ? Math.max(...charges, 1) : 1;

  return candidates.reduce((winner, item) => {
    const itemCharge = toFiniteNumber(item.body.btlHeaders?.["x-btl-customer-charge"]);
    const winnerCharge = toFiniteNumber(winner.body.btlHeaders?.["x-btl-customer-charge"]);
    const score = item.body.latency / maxLatency + (itemCharge === null ? 0 : itemCharge / maxCharge);
    const winnerScore =
      winner.body.latency / maxLatency + (winnerCharge === null ? 0 : winnerCharge / maxCharge);

    return score < winnerScore ? item : winner;
  }, candidates[0]);
}

function parseRequest(body: CompareRequest) {
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const requestedModels = Array.isArray(body.models) ? body.models : [];
  const models = requestedModels.filter((model): model is string => typeof model === "string" && ALLOWED_MODELS.has(model));

  if (!prompt) {
    return { error: "Prompt is required.", status: 400 };
  }

  if (models.length < 2) {
    return { error: "Select at least two available models to compare.", status: 400 };
  }

  return { prompt, models: [...new Set(models)] };
}

export async function POST(request: Request) {
  let body: CompareRequest;

  if (!process.env.GATEWAY_API_KEY) {
    const error = "Missing GATEWAY_API_KEY. Add it to .env.local and restart npm run dev.";
    console.error("[Runtime Radar] BTL Runtime configuration error", { error, endpoint: "/v1/chat/completions" });
    return NextResponse.json(
      { error, providerStatus: null, endpoint: "/v1/chat/completions", model: null },
      { status: 500 },
    );
  }

  try {
    body = (await request.json()) as CompareRequest;
  } catch {
    console.error("[Runtime Radar] Invalid /api/compare JSON body");
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = parseRequest(body);

  if ("error" in parsed) {
    console.error("[Runtime Radar] Invalid /api/compare request", { error: parsed.error, status: parsed.status });
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const settledCalls = await Promise.allSettled(parsed.models.map((model) => runBtlCompletion(parsed.prompt, model)));
  const settledResults = settledCalls.map((result, index) => {
    if (result.status === "fulfilled") return result.value;

    const error = result.reason instanceof Error ? result.reason.message : "Unknown /api/compare error.";
    return {
      ok: false as const,
      status: 502,
      body: {
        error,
        providerStatus: null,
        endpoint: "/v1/chat/completions",
        model: parsed.models[index],
        latency: null,
        usage: null,
        btlHeaders: null,
        responseId: null,
      },
    };
  });

  const successful = settledResults.filter((result): result is CompareSuccess => result.ok);
  const failed = settledResults.filter((result) => !result.ok);

  failed.forEach((result) => {
    console.error("[Runtime Radar] BTL Runtime compare call failed", {
      status: result.status,
      providerStatus: result.body.providerStatus ?? result.status,
      endpoint: result.body.endpoint ?? "/v1/chat/completions",
      model: result.body.model ?? "unknown",
      error: result.body.error,
    });
  });

  if (successful.length === 0) {
    const firstFailure = failed[0]?.body;
    return NextResponse.json(
      {
        error: "All selected models failed. Check API key, endpoint, or model availability.",
        reason: firstFailure?.error ?? "All model comparison calls failed.",
        providerStatus: firstFailure?.providerStatus ?? null,
        endpoint: firstFailure?.endpoint ?? "/v1/chat/completions",
        model: firstFailure?.model ?? parsed.models.join(", "),
        statusCode: failed[0]?.status ?? 502,
        results: settledResults.map((result) => result.body),
        failed: failed.map((result) => result.body),
      },
      { status: failed[0]?.status ?? 502 },
    );
  }

  const fastest = pickFastest(successful);
  const cheapest = pickCheapest(successful);
  const balanced = pickBalanced(successful);

  return NextResponse.json({
    results: settledResults.map((result) => result.body),
    failed: failed.map((result) => result.body),
    winners: {
      fastest: fastest.body.model,
      cheapest: cheapest?.body.model ?? null,
      balanced: balanced.body.model,
    },
  });
}
