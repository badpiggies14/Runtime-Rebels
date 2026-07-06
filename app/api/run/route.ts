import { NextResponse } from "next/server";
import { runBtlCompletion } from "@/lib/btl";

const ALLOWED_MODELS = new Set(["btl-2", "gpt-4.1-mini", "gpt-4.1-nano"]);

type RunRequest = {
  prompt?: unknown;
  model?: unknown;
};

export const runtime = "nodejs";

function parseRequest(body: RunRequest) {
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const model = typeof body.model === "string" ? body.model : "";

  if (!prompt) {
    return { error: "Prompt is required.", status: 400 };
  }

  if (!ALLOWED_MODELS.has(model)) {
    return { error: "Model unavailable. Choose btl-2, gpt-4.1-mini, or gpt-4.1-nano.", status: 400 };
  }

  return { prompt, model };
}

export async function POST(request: Request) {
  let body: RunRequest;

  if (!process.env.GATEWAY_API_KEY) {
    const error = "Missing GATEWAY_API_KEY. Add it to .env.local and restart npm run dev.";
    console.error("[Runtime Radar] BTL Runtime configuration error", { error, endpoint: "/v1/chat/completions" });
    return NextResponse.json(
      { error, providerStatus: null, endpoint: "/v1/chat/completions", model: null },
      { status: 500 },
    );
  }

  try {
    body = (await request.json()) as RunRequest;
  } catch {
    console.error("[Runtime Radar] Invalid /api/run JSON body");
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = parseRequest(body);

  if ("error" in parsed) {
    console.error("[Runtime Radar] Invalid /api/run request", { error: parsed.error, status: parsed.status });
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  try {
    const result = await runBtlCompletion(parsed.prompt, parsed.model);
    if (!result.ok) {
      console.error("[Runtime Radar] BTL Runtime run failed", {
        status: result.status,
        providerStatus: result.body.providerStatus ?? result.status,
        endpoint: result.body.endpoint ?? "/v1/chat/completions",
        model: result.body.model ?? parsed.model,
        error: result.body.error,
      });
    }

    return NextResponse.json({ ...result.body, statusCode: result.status }, { status: result.status });
  } catch (caught) {
    const error = caught instanceof Error ? caught.message : "Unknown /api/run error.";
    console.error("[Runtime Radar] Unexpected /api/run failure", { error, endpoint: "/v1/chat/completions", model: parsed.model });
    return NextResponse.json(
      {
        error,
        statusCode: 500,
        providerStatus: null,
        endpoint: "/v1/chat/completions",
        model: parsed.model,
      },
      { status: 500 },
    );
  }
}
