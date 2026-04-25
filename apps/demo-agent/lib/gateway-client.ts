// Direct x402 payment flow — bypasses GatewayClient SDK
// Works with the raw x402 facilitator and our middleware

import { createWalletClient, http, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { defineChain } from "viem";

const arcTestnet = defineChain({
  id: 5042002,
  name: "Arc Testnet",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc-testnet.arc.network"] } },
  testnet: true,
});

export interface AgentFetchResult {
  content: unknown;
  paid: boolean;
  txHash: string;
  amountPaid: number; // USDC, human-readable
}

function getAccount() {
  const privateKey = process.env.AGENT_PAYMENT_KEY as `0x${string}`;
  if (!privateKey) throw new Error("AGENT_PAYMENT_KEY not set");
  return privateKeyToAccount(privateKey);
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

  // paid mode — manual x402 flow:
  // 1. Request with x-ad-preference: skip → get 402 with PAYMENT-REQUIRED
  // 2. Sign EIP-712 payment payload
  // 3. Retry with payment-signature header
  console.log(`[agentFetch] Fetching ${url} — paid mode (x402 flow)`);

  // Step 1: trigger 402
  const challengeRes = await fetch(url, {
    headers: {
      "x-agent-id": "demo-agent",
      "x-ad-preference": "skip",
    },
  });

  if (challengeRes.status !== 402) {
    // Might already be free (non-agent path) or an error
    if (challengeRes.ok) {
      const data = await challengeRes.json();
      return { content: data, paid: false, txHash: "0x0", amountPaid: 0 };
    }
    const errorText = await challengeRes.text();
    throw new Error(`Expected 402 but got ${challengeRes.status}: ${errorText}`);
  }

  // Step 2: parse payment requirements from PAYMENT-REQUIRED header
  const paymentRequiredHeader = challengeRes.headers.get("PAYMENT-REQUIRED") ||
    challengeRes.headers.get("payment-required");
  if (!paymentRequiredHeader) {
    throw new Error("Missing PAYMENT-REQUIRED header in 402 response");
  }

  const paymentRequired = JSON.parse(Buffer.from(paymentRequiredHeader, "base64").toString("utf-8"));
  const requirements = paymentRequired.accepts?.[0];
  if (!requirements) {
    throw new Error("No payment requirements in 402 response");
  }

  console.log(`[agentFetch] Got 402 — need to pay ${requirements.amount} (raw) to ${requirements.payTo}`);

  // Step 3: Sign EIP-712 authorization
  const account = getAccount();
  const nonce = BigInt(Date.now());
  const validAfter = BigInt(0);
  const validBefore = BigInt(Math.floor(Date.now() / 1000) + requirements.maxTimeoutSeconds);

  // Create EIP-712 typed data for the payment
  const domain = {
    name: requirements.extra?.name || "USDC",
    version: requirements.extra?.version || "1",
    chainId: 5042002,
    verifyingContract: (requirements.extra?.verifyingContract || requirements.asset) as `0x${string}`,
  };

  const types = {
    TransferWithAuthorization: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
    ],
  };

  const nonceBytes32 = `0x${nonce.toString(16).padStart(64, "0")}` as `0x${string}`;

  const message = {
    from: account.address,
    to: requirements.payTo as `0x${string}`,
    value: BigInt(requirements.amount),
    validAfter,
    validBefore,
    nonce: nonceBytes32,
  };

  console.log(`[agentFetch] Signing EIP-712 authorization from ${account.address}...`);

  const signature = await account.signTypedData({
    domain,
    types,
    primaryType: "TransferWithAuthorization",
    message,
  });

  // Step 4: Build payment payload
  const paymentPayload = {
    x402Version: 2,
    scheme: "exact",
    network: "eip155:5042002",
    payload: {
      signature,
      authorization: {
        from: account.address,
        to: requirements.payTo,
        value: requirements.amount,
        validAfter: String(validAfter),
        validBefore: String(validBefore),
        nonce: nonceBytes32,
      },
    },
  };

  // Step 5: Retry request with signed payment
  const paymentSignatureHeader = Buffer.from(JSON.stringify(paymentPayload)).toString("base64");

  console.log(`[agentFetch] Retrying with payment-signature header...`);
  const paidRes = await fetch(url, {
    headers: {
      "x-agent-id": "demo-agent",
      "x-ad-preference": "skip",
      "payment-signature": paymentSignatureHeader,
    },
  });

  if (!paidRes.ok) {
    const errText = await paidRes.text();
    throw new Error(`Paid request failed (${paidRes.status}): ${errText}`);
  }

  // Parse PAYMENT-RESPONSE header for txHash
  const paymentResponseHeader = paidRes.headers.get("PAYMENT-RESPONSE") ||
    paidRes.headers.get("payment-response");
  let txHash = "0x0";
  let formattedAmount = 0.01;
  if (paymentResponseHeader) {
    try {
      const paymentResponse = JSON.parse(Buffer.from(paymentResponseHeader, "base64").toString("utf-8"));
      txHash = paymentResponse.transaction ?? "0x0";
    } catch {}
  }

  const data = await paidRes.json();
  console.log(`[agentFetch] Paid ${formattedAmount} USDC, txHash: ${txHash}`);

  return {
    content: data,
    paid: true,
    txHash,
    amountPaid: formattedAmount,
  };
}
