const BTL_HEADER_KEYS = [
  "x-btl-request-id",
  "x-btl-cache-tier",
  "x-btl-benchmark-cost",
  "x-btl-customer-charge",
  "x-btl-saved",
] as const;

type BtlHeaderKey = (typeof BTL_HEADER_KEYS)[number];
type BtlHeaders = Record<BtlHeaderKey, string | null> & {
  requestId: string | null;
};

type BtlChoice = {
  message?: {
    content?: string | Array<{ text?: string; type?: string }>;
  };
  text?: string;
};

type BtlResponse = {
  id?: string;
  choices?: BtlChoice[];
  usage?: unknown;
  model?: string;
  error?: {
    message?: string;
    type?: string;
  };
};

function getEndpoint() {
  const baseUrl = process.env.BTL_BASE_URL ?? "https://api.badtheorylabs.com/v1";
  return `${baseUrl.replace(/\/$/, "")}/chat/completions`;
}

function getHeader(headers: Headers, names: string[]) {
  for (const name of names) {
    const value = headers.get(name);
    if (value) return value;
  }
  return null;
}

function getBtlHeaders(headers: Headers): BtlHeaders {
  const captured = BTL_HEADER_KEYS.reduce(
    (acc, key) => {
      acc[key] = headers.get(key);
      return acc;
    },
    {} as Record<BtlHeaderKey, string | null>,
  );

  return {
    ...captured,
    requestId: getHeader(headers, ["x-btl-request-id", "x-request-id", "request-id", "x-correlation-id", "cf-ray"]),
  };
}

function extractOutput(data: BtlResponse) {
  const firstChoice = data.choices?.[0];
  const content = firstChoice?.message?.content;

  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => part.text)
      .filter(Boolean)
      .join("\n");
  }

  return firstChoice?.text ?? "";
}

export async function runBtlCompletion(prompt: string, model: string) {
  const apiKey = process.env.GATEWAY_API_KEY;
  const endpoint = getEndpoint();

  if (!apiKey) {
    return {
      ok: false as const,
      status: 500,
      body: {
        error: "Missing GATEWAY_API_KEY. Add it to .env.local and restart npm run dev.",
        providerStatus: null,
        endpoint,
        model,
        btlHeaders: null,
        responseId: null,
      },
    };
  }

  const startedAt = performance.now();

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content:
              "You are a concise, practical AI assistant. Return helpful output that is easy to evaluate in a runtime dashboard.",
          },
          { role: "user", content: prompt },
        ],
      }),
      cache: "no-store",
    });

    const latency = Math.round(performance.now() - startedAt);
    const text = await response.text();
    let data: BtlResponse = {};

    try {
      data = text ? (JSON.parse(text) as BtlResponse) : {};
    } catch {
      data = {};
    }

    const btlHeaders = getBtlHeaders(response.headers);
    const responseId = data.id ?? null;

    if (!response.ok) {
      const providerMessage = data.error?.message ?? text.trim();
      const message =
        providerMessage ||
        (response.status === 404
          ? "Model unavailable or endpoint not found."
          : `BTL Runtime request failed with status ${response.status}.`);

      return {
        ok: false as const,
        status: response.status,
        body: {
          error: message,
          providerStatus: response.status,
          model,
          endpoint,
          latency,
          btlHeaders,
          responseId,
          raw: data,
        },
      };
    }

    return {
      ok: true as const,
      status: 200,
      body: {
        output: extractOutput(data),
        model: data.model ?? model,
        endpoint,
        latency,
        usage: data.usage ?? null,
        btlHeaders,
        responseId,
      },
    };
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Unknown network error.";
    return {
      ok: false as const,
      status: 502,
      body: {
        error: `Network error while reaching BTL Runtime: ${message}`,
        providerStatus: null,
        model,
        endpoint,
        latency: Math.round(performance.now() - startedAt),
        btlHeaders: null,
        responseId: null,
      },
    };
  }
}
