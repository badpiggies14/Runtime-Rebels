# Runtime Radar

Runtime Radar is a premium AI runtime dashboard for the BTL Runtime Hackathon. It helps developers test prompts, compare models, and show proof of each runtime call without exposing secrets in the browser.

## What It Does

- Runs prompts through the BTL Runtime from a Next.js API route.
- Shows model output, latency, endpoint, token usage, cache tier, benchmark cost, customer charge, savings, and request ID.
- Compares the same prompt across `btl-2`, `gpt-4.1-mini`, and `gpt-4.1-nano`.
- Calculates fastest model, cheapest model, and best balanced model.
- Includes a raw runtime proof card for hackathon demos and judging.
- Provides a "Run Again to Test Cache" flow so cache behavior can be demonstrated live.

## How It Uses BTL Runtime

All BTL calls happen server-side through Next.js route handlers:

- `app/api/run/route.ts` sends one prompt/model request.
- `app/api/compare/route.ts` sends the same prompt to multiple selected models.

The app calls BTL with `fetch` directly so response headers can be captured and returned to the dashboard.

## Endpoint Used

```txt
POST https://api.badtheorylabs.com/v1/chat/completions
```

Runtime Radar reads these BTL headers:

- `x-btl-request-id`
- `x-btl-cache-tier`
- `x-btl-benchmark-cost`
- `x-btl-customer-charge`
- `x-btl-saved`

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create `.env.local`:

```bash
cp .env.example .env.local
```

3. Add your BTL Runtime key:

```txt
GATEWAY_API_KEY=your_btl_api_key_here
BTL_BASE_URL=https://api.badtheorylabs.com/v1
```

4. Start the app:

```bash
npm run dev
```

5. Open the local URL printed by Next.js.

## Demo Flow

1. Click **Test a Prompt**.
2. Choose a sample prompt or write your own.
3. Select a model.
4. Click **Run via BTL Runtime**.
5. Review output, latency, usage, costs, savings, request ID, and cache tier.
6. Click **Run Again to Test Cache** to demonstrate runtime cache behavior.
7. Select at least two models and click **Compare Models**.
8. Show the comparison table and winners for fastest, cheapest, and balanced model.
9. Scroll to **Runtime Proof** for the raw proof payload.

## Environment Variables

```txt
GATEWAY_API_KEY=your_btl_api_key_here
BTL_BASE_URL=https://api.badtheorylabs.com/v1
```

`GATEWAY_API_KEY` is only read in server-side API routes. It is never sent to the frontend and should only live in `.env.local`.

## Hackathon Submission Notes

- Required BTL Runtime call is implemented with `POST /v1/chat/completions`.
- Runtime proof is visible in the UI through captured BTL headers.
- The app is designed as a developer control tower, not a chatbot.
- Compare Mode demonstrates usefulness beyond a single prompt response.
- Error states cover empty prompts, missing API key, unavailable models, failed API responses, and network failures.
- `.env.local` is ignored by git.
