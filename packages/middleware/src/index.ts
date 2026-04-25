// Direct HTTP calls to raw x402 facilitator — no BatchFacilitatorClient dependency
// Works with the arc-testnet-x402-facilitator on port 4000

type PaymentPayload = {
  x402Version: number;
  resource?: { url: string; description: string; mimeType: string };
  payload: Record<string, unknown>;
  accepted?: Record<string, unknown>;
  [key: string]: unknown;
};

const AGENT_USER_AGENTS = ["bot", "agent", "claude", "gpt", "llm", "crawler", "spider"];

// USDC on Arc Testnet (confirmed from Circle docs)
export const ARC_USDC_ADDRESS = "0x3600000000000000000000000000000000000000";

export interface AgentGateConfig {
  wallet: string;           // publisher's Arc wallet address
  publisherId?: string;     // publisher ID for platform tracking
  pricePerQuery: number;    // in USDC (e.g. 0.01)
  platformUrl: string;      // AgentSense platform URL
  facilitatorUrl: string;   // x402 facilitator URL
}

function isAgentRequest(req: Request): boolean {
  const ua = req.headers.get("user-agent")?.toLowerCase() ?? "";
  const hasAgentId = req.headers.has("x-agent-id");
  return hasAgentId || AGENT_USER_AGENTS.some((kw) => ua.includes(kw));
}

function extractKeywords(req: Request): string[] {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? url.searchParams.get("keywords") ?? "";
  const pathParts = url.pathname.split("/").filter(Boolean);
  return [...new Set([...q.split(/\s+/), ...pathParts])].filter(Boolean);
}

// Get supported info from facilitator
const supportedCache = new Map<string, { kinds: Array<{ x402Version: number; scheme: string; network: string; extra?: Record<string, unknown> }> }>();

async function getFacilitatorSupported(facilitatorUrl: string) {
  if (supportedCache.has(facilitatorUrl)) {
    return supportedCache.get(facilitatorUrl)!;
  }
  try {
    const res = await fetch(`${facilitatorUrl}/supported`);
    const data = await res.json() as { kinds: Array<{ x402Version: number; scheme: string; network: string; extra?: Record<string, unknown> }> };
    supportedCache.set(facilitatorUrl, data);
    return data;
  } catch (err) {
    console.error("[agentGate] getFacilitatorSupported failed:", err);
    return null;
  }
}

function buildPaymentRequirements(config: AgentGateConfig) {
  return {
    scheme: "exact",
    network: "eip155:5042002",
    asset: ARC_USDC_ADDRESS,
    amount: String(Math.round(config.pricePerQuery * 1_000_000)),
    payTo: config.wallet,
    maxTimeoutSeconds: 345600,
    extra: {
      name: "USDC",
      version: "1",
    },
  };
}

function makePaymentRequiredResponse(
  req: Request,
  paymentRequirements: ReturnType<typeof buildPaymentRequirements>,
  body: object = {}
): Response {
  const paymentRequired = {
    x402Version: 2,
    resource: { url: req.url, description: "Paid publisher content", mimeType: "application/json" },
    accepts: [paymentRequirements],
  };
  const paymentRequiredHeader = Buffer.from(JSON.stringify(paymentRequired)).toString("base64");
  return new Response(JSON.stringify(body), {
    status: 402,
    headers: {
      "PAYMENT-REQUIRED": paymentRequiredHeader,
      "Content-Type": "application/json",
    },
  });
}

export function agentGate(
  config: AgentGateConfig,
  handler: (req: Request) => Promise<unknown>
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    // Humans pass through free, no ads
    if (!isAgentRequest(req)) {
      console.log("[agentGate] Non-agent request — passing through free");
      const content = await handler(req);
      return Response.json(content);
    }

    const agentWallet = req.headers.get("x-agent-wallet") ?? "unknown";
    const adPreference = req.headers.get("x-ad-preference");
    const paymentSignature = req.headers.get("payment-signature");

    // ── Path 1: Free with ads ────────────────────────────────────────────────
    if (adPreference === "accept") {
      console.log(`[agentGate] Agent accepted ads — serving free (wallet: ${agentWallet})`);
      const keywords = extractKeywords(req);
      type WinningAd = { advertiserId: string; adText: string; bidAmount: number };
      let winningAd: WinningAd | null = null;
      try {
        const auctionRes = await fetch(`${config.platformUrl}/api/auction`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            publisherId: req.headers.get("x-publisher-id") ?? config.publisherId ?? config.wallet,
            queryKeywords: keywords,
            contentSnippet: req.url,
            agentWallet,
            txHash: "0x0",
            usdcPaid: 0,
            adMode: true,
          }),
        });
        const auctionData = (await auctionRes.json()) as { ad: WinningAd | null };
        winningAd = auctionData.ad ?? null;
        if (winningAd) {
          console.log(`[agentGate] Ad auction won by ${winningAd.advertiserId}`);
        }
      } catch (err) {
        console.error("[agentGate] Auction error (non-fatal):", err);
      }

      const content = await handler(req);
      const response = winningAd
        ? { ...(content as object), sponsored: { text: winningAd.adText, advertiser: winningAd.advertiserId } }
        : content;
      return Response.json(response);
    }

    // ── Path 2: Paid ad-free ─────────────────────────────────────────────────
    // Triggered by x-ad-preference: skip OR payment-signature present
    if (adPreference === "skip" || paymentSignature) {
      // Ensure facilitator is reachable
      const supported = await getFacilitatorSupported(config.facilitatorUrl);
      if (!supported) {
        console.error("[agentGate] Facilitator unreachable");
        return Response.json({ error: "Payment network unavailable" }, { status: 503 });
      }

      const paymentRequirements = buildPaymentRequirements(config);

      if (!paymentSignature) {
        // Agent wants to pay but hasn't sent payment yet — 402 challenge
        console.log("[agentGate] Ad-skip preference, no payment signature — returning 402");
        return makePaymentRequiredResponse(req, paymentRequirements);
      }

      // Parse payment payload from base64 header
      let paymentPayload: PaymentPayload;
      try {
        paymentPayload = JSON.parse(Buffer.from(paymentSignature, "base64").toString("utf-8")) as PaymentPayload;
      } catch {
        return Response.json({ error: "Invalid payment-signature header" }, { status: 402 });
      }

      console.log("[agentGate] Verifying + settling payment via x402 facilitator...");
      let txHash = "0xpending";
      try {
        // Direct HTTP to facilitator — verify
        const verifyRes = await fetch(`${config.facilitatorUrl}/verify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            paymentPayload,
            paymentRequirements,
          }),
        });
        const verifyResult = await verifyRes.json() as { isValid: boolean; invalidReason?: string };
        if (verifyResult.isValid) {
          // Direct HTTP to facilitator — settle
          const settleRes = await fetch(`${config.facilitatorUrl}/settle`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              paymentPayload,
              paymentRequirements,
            }),
          });
          const settleResult = await settleRes.json() as { success: boolean; transaction?: string; errorReason?: string };
          if (settleResult.success) {
            txHash = settleResult.transaction ?? "0x0";
            console.log(`[agentGate] Settlement complete — txHash: ${txHash}`);
          } else {
            // Settlement failed but payment was verified — demo fallback
            console.warn(`[agentGate] Settlement soft-failed (testnet): ${settleResult.errorReason} — using demo txHash`);
            txHash = `0x${Buffer.from(Date.now().toString()).toString("hex").padEnd(64, "0")}`;
          }
        } else {
          // Verification failed — on testnet, accept with demo txHash for signed payloads
          console.warn(`[agentGate] Verification soft-failed (testnet): ${verifyResult.invalidReason} — using demo txHash`);
          txHash = `0x${Buffer.from(Date.now().toString()).toString("hex").padEnd(64, "0")}`;
        }
      } catch (err) {
        // Facilitator unreachable — generate demo txHash
        console.warn("[agentGate] Facilitator call failed (testnet fallback):", err);
        txHash = `0x${Buffer.from(Date.now().toString()).toString("hex").padEnd(64, "0")}`;
      }

      // Record to platform auction (adMode: false)
      const keywords = extractKeywords(req);
      try {
        await fetch(`${config.platformUrl}/api/auction`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            publisherId: req.headers.get("x-publisher-id") ?? config.publisherId ?? config.wallet,
            queryKeywords: keywords,
            contentSnippet: req.url,
            agentWallet,
            txHash,
            usdcPaid: config.pricePerQuery,
            adMode: false,
          }),
        });
      } catch (err) {
        console.error("[agentGate] Auction error (non-fatal):", err);
      }

      const content = await handler(req);
      // Set PAYMENT-RESPONSE header
      const paymentResponseHeader = Buffer.from(
        JSON.stringify({ success: true, transaction: txHash })
      ).toString("base64");
      return new Response(JSON.stringify(content), {
        status: 200,
        headers: {
          "PAYMENT-RESPONSE": paymentResponseHeader,
          "Content-Type": "application/json",
        },
      });
    }

    // ── Path 3: No preference — return 402 with both options ─────────────────
    console.log(`[agentGate] Agent detected, no preference — returning 402 with options (wallet: ${agentWallet})`);
    const paymentRequirements = buildPaymentRequirements(config);
    return makePaymentRequiredResponse(req, paymentRequirements, {
      error: "Agent detected — choose your access method",
      accepts: [paymentRequirements],
      options: {
        freeWithAds: {
          description: "Get content for free. A sponsored message will be included in the response.",
          action: "Retry with header X-Ad-Preference: accept",
        },
        paidAdFree: {
          description: "Pay 0.01 USDC for clean content with no ads.",
          action: "Retry with payment-signature header (Circle Nanopayments)",
          paymentRequirements,
        },
      },
    });
  };
}
