import { BatchFacilitatorClient } from "@circle-fin/x402-batching/server";

// Matches the internal PaymentPayload type expected by BatchFacilitatorClient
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
  pricePerQuery: number;    // in USDC (e.g. 0.01)
  platformUrl: string;      // AgentSense platform URL
  facilitatorUrl: string;   // x402 facilitator URL (Circle Gateway URL)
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

// Cache verifyingContract per facilitator URL (needed for GatewayWalletBatched scheme)
const verifyingContractCache = new Map<string, string>();

async function getVerifyingContract(facilitatorUrl: string): Promise<string | null> {
  if (verifyingContractCache.has(facilitatorUrl)) {
    return verifyingContractCache.get(facilitatorUrl)!;
  }
  try {
    const facilitator = new BatchFacilitatorClient({ url: facilitatorUrl });
    const supported = await facilitator.getSupported();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const kind = (supported.kinds as any[])?.find(
      (k) => k.network === "eip155:5042002" && k.extra?.verifyingContract
    );
    if (kind?.extra?.verifyingContract) {
      verifyingContractCache.set(facilitatorUrl, kind.extra.verifyingContract as string);
      return kind.extra.verifyingContract as string;
    }
  } catch (err) {
    console.error("[agentGate] getSupported failed:", err);
  }
  return null;
}

function buildPaymentRequirements(config: AgentGateConfig, verifyingContract: string) {
  return {
    scheme: "exact",
    network: "eip155:5042002",
    asset: ARC_USDC_ADDRESS,
    amount: String(Math.round(config.pricePerQuery * 1_000_000)),
    payTo: config.wallet,
    maxTimeoutSeconds: 345600,
    extra: {
      name: "GatewayWalletBatched",
      version: "1",
      verifyingContract,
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
            publisherId: req.headers.get("x-publisher-id") ?? config.wallet,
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
      const verifyingContract = await getVerifyingContract(config.facilitatorUrl);
      if (!verifyingContract) {
        console.error("[agentGate] No verifyingContract available from facilitator");
        return Response.json({ error: "Payment network unavailable" }, { status: 503 });
      }
      const paymentRequirements = buildPaymentRequirements(config, verifyingContract);

      if (!paymentSignature) {
        // Agent wants to pay but hasn't sent payment yet — 402 challenge with PAYMENT-REQUIRED header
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

      console.log("[agentGate] Verifying + settling payment via Circle BatchFacilitatorClient...");
      let txHash = "0xpending";
      try {
        const facilitator = new BatchFacilitatorClient({ url: config.facilitatorUrl });
        const verifyResult = await facilitator.verify(paymentPayload, paymentRequirements);
        if (!verifyResult.isValid) {
          console.error(`[agentGate] Payment verification failed: ${verifyResult.invalidReason}`);
          return makePaymentRequiredResponse(req, paymentRequirements);
        }
        const settleResult = await facilitator.settle(paymentPayload, paymentRequirements);
        if (!settleResult.success) {
          console.error(`[agentGate] Settlement rejected: ${settleResult.errorReason}`);
          return Response.json({ error: "Payment settlement rejected" }, { status: 402 });
        }
        txHash = settleResult.transaction;
        console.log(`[agentGate] Settlement complete — txHash: ${txHash}`);
      } catch (err) {
        console.error("[agentGate] Settlement failed:", err);
        return Response.json({ error: "Payment settlement failed" }, { status: 402 });
      }

      // Record to platform auction (adMode: false)
      const keywords = extractKeywords(req);
      try {
        await fetch(`${config.platformUrl}/api/auction`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            publisherId: req.headers.get("x-publisher-id") ?? config.wallet,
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
      // Set PAYMENT-RESPONSE header so GatewayClient can read the txHash and compute formattedAmount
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
    const verifyingContract = await getVerifyingContract(config.facilitatorUrl);
    if (verifyingContract) {
      const paymentRequirements = buildPaymentRequirements(config, verifyingContract);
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
    }

    // Fallback: no verifyingContract, offer ad path only
    return Response.json(
      {
        error: "Agent detected — choose your access method",
        options: {
          freeWithAds: {
            description: "Get content for free. A sponsored message will be included in the response.",
            action: "Retry with header X-Ad-Preference: accept",
          },
        },
      },
      { status: 402 }
    );
  };
}
