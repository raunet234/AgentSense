import { BatchFacilitatorClient } from "@circle-fin/x402-batching/server";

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
    const amountRequired = Math.round(config.pricePerQuery * 1_000_000); // USDC 6 decimals

    const paymentRequirements = {
      scheme: "exact",
      network: "eip155:5042002",
      amount: String(amountRequired),
      asset: ARC_USDC_ADDRESS,
      payTo: config.wallet,
      maxTimeoutSeconds: 300,
    };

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
    // Triggered by X-Ad-Preference: skip OR payment-signature present
    if (adPreference === "skip" || paymentSignature) {
      if (!paymentSignature) {
        // Agent wants to pay but hasn't sent payment yet — standard x402 challenge
        console.log("[agentGate] Ad-skip preference, no payment signature — returning 402");
        return Response.json(
          { accepts: [paymentRequirements], error: "Payment required" },
          { status: 402 }
        );
      }

      // Parse and settle payment
      let paymentPayload: { x402Version: number; payload: Record<string, unknown> };
      try {
        paymentPayload = JSON.parse(Buffer.from(paymentSignature, "base64").toString("utf-8"));
      } catch {
        return Response.json(
          { accepts: [paymentRequirements], error: "Invalid payment-signature header" },
          { status: 402 }
        );
      }

      console.log("[agentGate] Settling payment via Circle BatchFacilitatorClient...");
      let txHash = "0xpending";
      try {
        const facilitator = new BatchFacilitatorClient({ url: config.facilitatorUrl });
        const settleResult = await facilitator.settle(paymentPayload, paymentRequirements);
        if (!settleResult.success) {
          console.error(`[agentGate] Settlement rejected: ${settleResult.errorReason}`);
          return Response.json(
            { accepts: [paymentRequirements], error: "Payment settlement rejected" },
            { status: 402 }
          );
        }
        txHash = settleResult.transaction;
        console.log(`[agentGate] Settlement complete — txHash: ${txHash}`);
      } catch (err) {
        console.error("[agentGate] Settlement failed:", err);
        return Response.json(
          { accepts: [paymentRequirements], error: "Payment settlement failed" },
          { status: 402 }
        );
      }

      // Auction with adMode: false — no ad injection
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
      return Response.json(content);
    }

    // ── Path 3: No preference — return 402 with both options ─────────────────
    console.log(`[agentGate] Agent detected, no preference — returning 402 with options (wallet: ${agentWallet})`);
    return Response.json(
      {
        error: "Agent detected — choose your access method",
        // top-level accepts for x402-compatible clients (e.g. GatewayClient)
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
      },
      { status: 402 }
    );
  };
}
