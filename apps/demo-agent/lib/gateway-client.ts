import { GatewayClient } from "@circle-fin/x402-batching/client";

export interface AgentFetchResult {
  content: unknown;
  paid: boolean;
  txHash: string;
  amountPaid: number; // USDC, human-readable
}

let _client: InstanceType<typeof GatewayClient> | null = null;

function getClient(): InstanceType<typeof GatewayClient> {
  if (!_client) {
    const privateKey = process.env.AGENT_PAYMENT_KEY as `0x${string}`;
    if (!privateKey) throw new Error("AGENT_PAYMENT_KEY not set");
    _client = new GatewayClient({
      chain: "arcTestnet",
      privateKey,
    });
    console.log("[GatewayClient] Initialized for Arc Testnet");
  }
  return _client;
}

export async function agentFetch(
  url: string,
  mode: "ad" | "paid" = "paid"
): Promise<AgentFetchResult> {
  if (mode === "ad") {
    console.log(`[agentFetch] Fetching ${url} — ad-supported (free)`);
    const res = await fetch(url, {
      headers: {
        "x-agent-id": "demo-agent",
        "x-ad-preference": "accept",
      },
    });
    const data = await res.json();
    return {
      content: data,
      paid: false,
      txHash: "0x0",
      amountPaid: 0,
    };
  }

  // paid mode — GatewayClient handles 402 → sign EIP-3009 → retry
  const client = getClient();
  console.log(`[agentFetch] Fetching ${url} via Circle Nanopayments (paid)`);
  const result = await client.pay(url, { headers: { "x-agent-id": "demo-agent" } });
  console.log(`[agentFetch] Paid ${result.formattedAmount} USDC, txHash: ${result.transaction}`);
  return {
    content: result.data,
    paid: true,
    txHash: result.transaction,
    amountPaid: Number(result.formattedAmount),
  };
}
