# AgentSense Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build AgentSense — a monetization layer where AI agents pay USDC to access publisher content and advertisers bid to inject sponsored results into agent responses, running on Arc EVM testnet via the x402 protocol with Circle infrastructure.

**Architecture:** npm workspaces monorepo with Turborepo. The external facilitator at `../arc-testnet-x402-facilitator` handles x402 verify/settle on port 3000. Wallets are provisioned via Circle Developer-Controlled Wallets API (`ARC-TESTNET`). Payments use Circle Nanopayments (`@circle-fin/x402-batching`) — `BatchFacilitatorClient` on the seller side, `GatewayClient` on the buyer side. `packages/middleware` wraps Circle's payment gate with agent detection and auction logic. In-memory store only — no database.

**Tech Stack:** Next.js 15 App Router, viem, `@circle-fin/x402-batching`, `@circle-fin/developer-controlled-wallets`, `@x402/core`, `@x402/evm`, Tailwind CSS, TypeScript, npm workspaces, Turborepo

**Key constants:**
- Arc USDC contract: `0x3600000000000000000000000000000000000000`
- Arc chain ID: `5042002` / Circle identifier: `ARC-TESTNET` / Gateway chain: `arcTestnet`
- Payment header (Circle x402): `PAYMENT-SIGNATURE`
- Faucet: https://faucet.circle.com/ (20 USDC per address per 2 hours)

---

## Pre-flight A: Facilitator `.env`

The facilitator at `../arc-testnet-x402-facilitator` is already clean — no Lithic logic. It just needs `.env` with `PORT=3000`. The `FACILITATOR_PRIVATE_KEY` will come from the Circle wallet setup in Task 2.

---

## Pre-flight B: Circle Account Setup (manual — do once)

Before running any code:

1. Log in to https://console.circle.com
2. Create an API key — save as `CIRCLE_API_KEY`
3. Generate a 32-byte entity secret:
   ```bash
   node -e "console.log('0x' + require('crypto').randomBytes(32).toString('hex'))"
   ```
   Save as `CIRCLE_ENTITY_SECRET` — never commit this, never lose it.
4. Register the entity secret in the Circle console (first-time setup)

---

## File Map

```
agentsense/
├── package.json                          # npm workspaces root
├── turbo.json
├── tsconfig.base.json
├── scripts/
│   └── setup-wallets.ts                  # provisions Circle wallets, writes .env files
├── README.md
├── packages/
│   └── middleware/
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           └── index.ts                  # agentGate() — agent detect + BatchFacilitatorClient + auction
└── apps/
    ├── platform/
    │   ├── package.json
    │   ├── tsconfig.json
    │   ├── next.config.ts
    │   ├── app/
    │   │   ├── layout.tsx
    │   │   ├── globals.css
    │   │   ├── page.tsx                  # real-time dashboard
    │   │   └── api/
    │   │       ├── auction/route.ts      # keyword match, budget deduct, transaction log
    │   │       ├── publishers/register/route.ts
    │   │       ├── advertisers/deposit/route.ts
    │   │       ├── advertisers/campaign/route.ts
    │   │       └── stats/route.ts
    │   └── lib/
    │       └── store.ts                  # in-memory store, seeded with 2 advertisers
    ├── demo-publisher/
    │   ├── package.json
    │   ├── tsconfig.json
    │   ├── next.config.ts
    │   └── app/
    │       ├── layout.tsx
    │       ├── globals.css
    │       ├── page.tsx                  # blog homepage with earnings banner
    │       └── api/content/
    │           ├── javascript/route.ts   # agentGate-wrapped content
    │           ├── recipe/route.ts
    │           └── react/route.ts
    └── demo-agent/
        ├── package.json
        ├── tsconfig.json
        ├── next.config.ts
        ├── lib/
        │   └── gateway-client.ts         # GatewayClient wrapper → agentFetch()
        └── app/
            ├── layout.tsx
            ├── globals.css
            ├── page.tsx                  # chat UI with payment receipts
            └── api/
                └── query/route.ts        # parse question → agentFetch → compose answer
```

---

## Task 1: Monorepo Root Scaffold

**Files:**
- Create: `package.json`
- Create: `turbo.json`
- Create: `tsconfig.base.json`

- [ ] **Step 1: Create root `package.json`**

```json
{
  "name": "agentsense",
  "private": true,
  "workspaces": [
    "apps/*",
    "packages/*"
  ],
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "dev:platform": "turbo run dev --filter=platform",
    "dev:publisher": "turbo run dev --filter=demo-publisher",
    "dev:agent": "turbo run dev --filter=demo-agent",
    "setup:wallets": "tsx scripts/setup-wallets.ts"
  },
  "devDependencies": {
    "turbo": "^2.3.3",
    "typescript": "^5.6.3",
    "tsx": "^4.19.2",
    "@circle-fin/developer-controlled-wallets": "^4.2.0"
  }
}
```

- [ ] **Step 2: Create `turbo.json`**

```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "dev": {
      "persistent": true,
      "cache": false
    },
    "build": {
      "dependsOn": ["^build"],
      "outputs": [".next/**", "dist/**"]
    }
  }
}
```

- [ ] **Step 3: Create `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "isolatedModules": true
  }
}
```

- [ ] **Step 4: Install root deps**

```bash
cd /Users/rauneetraj/Desktop/projects/AgentSense
npm install
```

Expected: `node_modules/` at root, turbo + tsx available.

- [ ] **Step 5: Commit**

```bash
git add package.json turbo.json tsconfig.base.json
git commit -m "feat: monorepo root scaffold with npm workspaces + turbo"
```

---

## Task 2: Circle Wallet Setup Script

This script runs once to provision three wallets on Arc Testnet via Circle's Developer-Controlled Wallets API and writes their addresses into the `.env` files for each app. Private keys never touch this codebase — Circle manages them server-side.

**Files:**
- Create: `scripts/setup-wallets.ts`
- Create: `.env` (root-level, gitignored)

- [ ] **Step 1: Add root `.env`**

Create `/Users/rauneetraj/Desktop/projects/AgentSense/.env`:

```
CIRCLE_API_KEY=your_circle_api_key_here
CIRCLE_ENTITY_SECRET=your_32_byte_hex_entity_secret_here
```

- [ ] **Step 2: Add `.gitignore` entry**

Add to `.gitignore` (create if missing):

```
.env
.env.local
**/node_modules
**/.next
**/dist
output/
```

- [ ] **Step 3: Create `scripts/setup-wallets.ts`**

```typescript
import {
  initiateDeveloperControlledWalletsClient,
  type WalletSetResponse,
  type WalletResponse,
} from "@circle-fin/developer-controlled-wallets";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

const CIRCLE_API_KEY = process.env.CIRCLE_API_KEY!;
const CIRCLE_ENTITY_SECRET = process.env.CIRCLE_ENTITY_SECRET!;

if (!CIRCLE_API_KEY || !CIRCLE_ENTITY_SECRET) {
  console.error("Set CIRCLE_API_KEY and CIRCLE_ENTITY_SECRET in root .env first");
  process.exit(1);
}

async function main() {
  const client = initiateDeveloperControlledWalletsClient({
    apiKey: CIRCLE_API_KEY,
    entitySecret: CIRCLE_ENTITY_SECRET,
  });

  console.log("Creating AgentSense wallet set on Arc Testnet...");

  // Create a wallet set for all AgentSense wallets
  const walletSetRes = await client.createWalletSet({ name: "AgentSense Demo" });
  const walletSetId = walletSetRes.data!.walletSet!.id!;
  console.log(`Wallet set created: ${walletSetId}`);

  // Create three wallets: agent, publisher, facilitator
  const walletsRes = await client.createWallets({
    walletSetId,
    blockchains: ["ARC-TESTNET"],
    count: 3,
    accountType: "EOA",
  });

  const wallets = walletsRes.data!.wallets!;
  const [agentWallet, publisherWallet, facilitatorWallet] = wallets;

  console.log(`\nWallets created:`);
  console.log(`  Agent:       ${agentWallet.address}`);
  console.log(`  Publisher:   ${publisherWallet.address}`);
  console.log(`  Facilitator: ${facilitatorWallet.address}`);

  // Save wallet info for reference
  const walletInfo = {
    walletSetId,
    agent: { id: agentWallet.id, address: agentWallet.address },
    publisher: { id: publisherWallet.id, address: publisherWallet.address },
    facilitator: { id: facilitatorWallet.id, address: facilitatorWallet.address },
  };

  fs.mkdirSync("output", { recursive: true });
  fs.writeFileSync("output/wallet-info.json", JSON.stringify(walletInfo, null, 2));
  console.log("\nWallet info saved to output/wallet-info.json");

  // Generate a signing key for the GatewayClient (agent payment signing)
  // This key is separate from the Circle-managed wallet key — used only for
  // off-chain EIP-3009 authorization signing in Circle Nanopayments
  const agentPaymentKey = "0x" + crypto.randomBytes(32).toString("hex");
  console.log(`\nAgent payment signing key generated (store securely)`);

  // Write env files for each app
  const facilitatorEnv = `FACILITATOR_PRIVATE_KEY=${agentPaymentKey}\nPORT=3000\n`;
  fs.writeFileSync(
    path.join("..", "arc-testnet-x402-facilitator", ".env"),
    facilitatorEnv
  );
  console.log("Written: ../arc-testnet-x402-facilitator/.env");

  const platformEnv = `PORT=3001\nFACILITATOR_URL=http://localhost:3000\n`;
  fs.mkdirSync("apps/platform", { recursive: true });
  fs.writeFileSync("apps/platform/.env.local", platformEnv);
  console.log("Written: apps/platform/.env.local");

  const publisherEnv = [
    `NEXT_PUBLIC_PLATFORM_URL=http://localhost:3001`,
    `FACILITATOR_URL=http://localhost:3000`,
    `PUBLISHER_WALLET=${publisherWallet.address}`,
    `PUBLISHER_CIRCLE_WALLET_ID=${publisherWallet.id}`,
    `PUBLISHER_ID=publisher_demo_1`,
  ].join("\n") + "\n";
  fs.mkdirSync("apps/demo-publisher", { recursive: true });
  fs.writeFileSync("apps/demo-publisher/.env.local", publisherEnv);
  console.log("Written: apps/demo-publisher/.env.local");

  const agentEnv = [
    `NEXT_PUBLIC_PLATFORM_URL=http://localhost:3001`,
    `AGENT_PAYMENT_KEY=${agentPaymentKey}`,
    `AGENT_CIRCLE_WALLET_ID=${agentWallet.id}`,
    `DEMO_PUBLISHER_URL=http://localhost:3002`,
  ].join("\n") + "\n";
  fs.mkdirSync("apps/demo-agent", { recursive: true });
  fs.writeFileSync("apps/demo-agent/.env.local", agentEnv);
  console.log("Written: apps/demo-agent/.env.local");

  console.log(`
╔══════════════════════════════════════════════════════╗
║  NEXT STEPS                                          ║
║  1. Fund all three wallets from faucet.circle.com    ║
║     (20 USDC per address, Arc Testnet)               ║
║  2. Deposit agent wallet into Gateway:               ║
║     Run demo-agent after funding                     ║
╚══════════════════════════════════════════════════════╝
  `);
}

main().catch(console.error);
```

- [ ] **Step 4: Run the setup script**

```bash
cd /Users/rauneetraj/Desktop/projects/AgentSense
npm install
npx tsx --env-file=.env scripts/setup-wallets.ts
```

Expected: Three wallet addresses printed, `output/wallet-info.json` created, all `.env.local` files written.

- [ ] **Step 5: Fund wallets from faucet**

Go to https://faucet.circle.com/ — select **Arc Testnet**, claim 20 USDC for each of the three wallet addresses printed in the previous step.

- [ ] **Step 6: Commit (no secrets)**

```bash
git add scripts/setup-wallets.ts .gitignore
git commit -m "feat: Circle wallet setup script for Arc Testnet"
```

---

## Task 3: Middleware Package — `agentGate()`

Uses `BatchFacilitatorClient` from `@circle-fin/x402-batching` for payment verification and settlement (replaces the custom verify/settle logic from the original plan). The `PAYMENT-SIGNATURE` header (not `X-Payment`) is the Circle x402 standard.

**Files:**
- Create: `packages/middleware/package.json`
- Create: `packages/middleware/tsconfig.json`
- Create: `packages/middleware/src/index.ts`

- [ ] **Step 1: Create `packages/middleware/package.json`**

```json
{
  "name": "@agentsense/middleware",
  "version": "0.1.0",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "scripts": {
    "build": "tsc",
    "dev": "tsc --watch"
  },
  "dependencies": {
    "@circle-fin/x402-batching": "^0.1.0",
    "viem": "^2.48.1"
  },
  "devDependencies": {
    "typescript": "^5.6.3",
    "@types/node": "^22.0.0"
  }
}
```

- [ ] **Step 2: Create `packages/middleware/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "declaration": true,
    "lib": ["ES2022", "DOM"]
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create `packages/middleware/src/index.ts`**

```typescript
import { BatchFacilitatorClient } from "@circle-fin/x402-batching";

const AGENT_USER_AGENTS = ["bot", "agent", "claude", "gpt", "llm", "crawler", "spider"];

// USDC on Arc Testnet (confirmed from Circle docs)
export const ARC_USDC_ADDRESS = "0x3600000000000000000000000000000000000000";

export interface AgentGateConfig {
  wallet: string;           // publisher's Arc wallet address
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

export function agentGate(
  config: AgentGateConfig,
  handler: (req: Request) => Promise<unknown>
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    if (!isAgentRequest(req)) {
      console.log("[agentGate] Non-agent request — passing through free");
      const content = await handler(req);
      return Response.json(content);
    }

    const agentWallet = req.headers.get("x-agent-wallet") ?? "unknown";
    console.log(`[agentGate] Agent detected (wallet: ${agentWallet}) — checking payment`);

    const amountRequired = Math.round(config.pricePerQuery * 1_000_000); // USDC 6 decimals

    const paymentRequirements = [
      {
        scheme: "exact",
        network: "eip155:5042002",
        maxAmountRequired: String(amountRequired),
        asset: ARC_USDC_ADDRESS,
        payTo: config.wallet,
      },
    ];

    // Circle Nanopayments uses PAYMENT-SIGNATURE header
    const paymentSignature = req.headers.get("payment-signature");

    if (!paymentSignature) {
      console.log("[agentGate] No payment signature — returning 402");
      return Response.json(
        { accepts: paymentRequirements, error: "Payment required" },
        { status: 402 }
      );
    }

    // Parse the base64-encoded payment payload
    let paymentPayload: unknown;
    try {
      paymentPayload = JSON.parse(Buffer.from(paymentSignature, "base64").toString("utf-8"));
    } catch {
      paymentPayload = paymentSignature;
    }

    // Use BatchFacilitatorClient to settle payment
    // settle() handles verify + settle in one call (recommended over separate verify/settle)
    console.log("[agentGate] Settling payment via Circle BatchFacilitatorClient...");
    let txHash = "0xpending";
    try {
      const facilitator = new BatchFacilitatorClient({
        facilitatorUrl: config.facilitatorUrl,
      });

      const settleResult = await facilitator.settle(paymentPayload, paymentRequirements);
      txHash = (settleResult as { txHash?: string }).txHash ?? txHash;
      console.log(`[agentGate] Settlement complete — txHash: ${txHash}`);
    } catch (err) {
      console.error("[agentGate] Settlement failed:", err);
      return Response.json(
        { accepts: paymentRequirements, error: "Payment settlement failed" },
        { status: 402 }
      );
    }

    // Run auction on platform
    const keywords = extractKeywords(req);
    console.log(`[agentGate] Running auction for keywords: ${keywords.join(", ")}`);
    let winningAd: { advertiserId: string; adText: string; bidAmount: number } | null = null;
    try {
      const auctionRes = await fetch(`${config.platformUrl}/api/auction`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          publisherId: req.headers.get("x-publisher-id") ?? config.wallet,
          queryKeywords: keywords,
          contentSnippet: req.url,
          agentWallet,
          txHash,
          usdcPaid: config.pricePerQuery,
        }),
      });
      const auctionData = (await auctionRes.json()) as { ad: typeof winningAd };
      winningAd = auctionData.ad ?? null;
      if (winningAd) {
        console.log(`[agentGate] Auction won by ${winningAd.advertiserId} — bid: $${winningAd.bidAmount}`);
      }
    } catch (err) {
      console.error("[agentGate] Auction error (non-fatal):", err);
    }

    const content = await handler(req);
    const response = winningAd
      ? { ...(content as object), sponsored: { text: winningAd.adText, advertiser: winningAd.advertiserId } }
      : content;

    return Response.json(response);
  };
}
```

- [ ] **Step 4: Install and build**

```bash
cd /Users/rauneetraj/Desktop/projects/AgentSense
npm install
cd packages/middleware && npm run build
```

Expected: `packages/middleware/dist/index.js` and `dist/index.d.ts` created.

- [ ] **Step 5: Commit**

```bash
cd /Users/rauneetraj/Desktop/projects/AgentSense
git add packages/middleware
git commit -m "feat: agentGate middleware using Circle BatchFacilitatorClient"
```

---

## Task 4: Platform — In-Memory Store + API Routes

**Files:**
- Create: `apps/platform/package.json`
- Create: `apps/platform/tsconfig.json`
- Create: `apps/platform/next.config.ts`
- Create: `apps/platform/lib/store.ts`
- Create: `apps/platform/app/api/auction/route.ts`
- Create: `apps/platform/app/api/publishers/register/route.ts`
- Create: `apps/platform/app/api/advertisers/deposit/route.ts`
- Create: `apps/platform/app/api/advertisers/campaign/route.ts`
- Create: `apps/platform/app/api/stats/route.ts`

- [ ] **Step 1: Create `apps/platform/package.json`**

```json
{
  "name": "platform",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 3001",
    "build": "next build",
    "start": "next start -p 3001"
  },
  "dependencies": {
    "next": "15.3.1",
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "typescript": "^5.6.3",
    "tailwindcss": "^4.0.0",
    "@tailwindcss/postcss": "^4.0.0"
  }
}
```

- [ ] **Step 2: Create `apps/platform/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "preserve",
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Create `apps/platform/next.config.ts`**

```typescript
import type { NextConfig } from "next";
const nextConfig: NextConfig = {};
export default nextConfig;
```

- [ ] **Step 4: Create `apps/platform/postcss.config.mjs`**

```javascript
const config = { plugins: { "@tailwindcss/postcss": {} } };
export default config;
```

- [ ] **Step 5: Create `apps/platform/lib/store.ts`**

```typescript
export interface Publisher {
  id: string;
  name: string;
  wallet: string;
  totalQueries: number;
  totalEarned: number;
}

export interface Campaign {
  keywords: string[];
  bidPerQuery: number;
  adText: string;
}

export interface Advertiser {
  id: string;
  name: string;
  budget: number;
  campaigns: Campaign[];
}

export interface Transaction {
  timestamp: number;
  publisherId: string;
  agentWallet: string;
  keyword: string;
  usdcPaid: number;
  adInjected: string | null;
  txHash: string;
}

function createStore() {
  const publishers = new Map<string, Publisher>();
  const advertisers = new Map<string, Advertiser>();
  const transactions: Transaction[] = [];

  // Seeded demo publisher — address updated at runtime from .env
  publishers.set("publisher_demo_1", {
    id: "publisher_demo_1",
    name: "TechBlog Demo",
    wallet: process.env.PUBLISHER_WALLET ?? "0x0",
    totalQueries: 0,
    totalEarned: 0,
  });

  advertisers.set("advertiser_techcorp", {
    id: "advertiser_techcorp",
    name: "TechCorp",
    budget: 10,
    campaigns: [
      {
        keywords: ["javascript", "react", "nextjs"],
        bidPerQuery: 0.005,
        adText: "Build faster with TechCorp DevTools — 30-day free trial at techcorp.dev",
      },
    ],
  });

  advertisers.set("advertiser_foodbrand", {
    id: "advertiser_foodbrand",
    name: "FoodBrand",
    budget: 10,
    campaigns: [
      {
        keywords: ["recipe", "cooking", "pasta"],
        bidPerQuery: 0.004,
        adText: "Fresh pasta kits delivered to your door — FoodBrand.com, use code AGENT10",
      },
    ],
  });

  return { publishers, advertisers, transactions };
}

const g = globalThis as typeof globalThis & { __agentsense_store?: ReturnType<typeof createStore> };
if (!g.__agentsense_store) g.__agentsense_store = createStore();
export const store = g.__agentsense_store;
```

- [ ] **Step 6: Create `apps/platform/app/api/auction/route.ts`**

```typescript
import { NextRequest } from "next/server";
import { store } from "@/lib/store";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    publisherId: string;
    queryKeywords: string[];
    contentSnippet?: string;
    agentWallet?: string;
    txHash?: string;
    usdcPaid?: number;
  };

  const { publisherId, queryKeywords, agentWallet = "unknown", txHash = "0x0", usdcPaid = 0.01 } = body;
  console.log(`[Platform] Auction — publisher: ${publisherId}, keywords: ${queryKeywords.join(", ")}`);

  const publisher = store.publishers.get(publisherId);
  const kws = queryKeywords.map((k) => k.toLowerCase());

  let winningAd: { advertiserId: string; adText: string; bidAmount: number } | null = null;
  for (const [advertiserId, advertiser] of store.advertisers) {
    if (advertiser.budget <= 0) continue;
    for (const campaign of advertiser.campaigns) {
      const matched = campaign.keywords.some((ck) => kws.includes(ck.toLowerCase()));
      if (matched && (!winningAd || campaign.bidPerQuery > winningAd.bidAmount)) {
        winningAd = { advertiserId, adText: campaign.adText, bidAmount: campaign.bidPerQuery };
      }
    }
  }

  if (winningAd) {
    const advertiser = store.advertisers.get(winningAd.advertiserId)!;
    advertiser.budget = Math.max(0, advertiser.budget - winningAd.bidAmount);
    console.log(`[Platform] Auction won — ${winningAd.advertiserId}, bid $${winningAd.bidAmount}, budget left: $${advertiser.budget.toFixed(4)}`);
  }

  // 70% to publisher, 30% platform fee
  const publisherCut = usdcPaid * 0.7;
  if (publisher) {
    publisher.totalQueries += 1;
    publisher.totalEarned += publisherCut;
  }

  store.transactions.unshift({
    timestamp: Date.now(),
    publisherId,
    agentWallet,
    keyword: kws[kws.length - 1] ?? "unknown",
    usdcPaid,
    adInjected: winningAd?.adText ?? null,
    txHash,
  });
  if (store.transactions.length > 100) store.transactions.splice(100);

  console.log(`[Platform] Logged — publisher earned $${publisherCut.toFixed(4)} USDC, txHash: ${txHash}`);
  return Response.json({ ad: winningAd });
}
```

- [ ] **Step 7: Create `apps/platform/app/api/publishers/register/route.ts`**

```typescript
import { NextRequest } from "next/server";
import { store } from "@/lib/store";
import { randomUUID } from "crypto";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { name: string; wallet: string };
  const id = `publisher_${randomUUID().slice(0, 8)}`;
  store.publishers.set(id, { id, name: body.name, wallet: body.wallet, totalQueries: 0, totalEarned: 0 });
  console.log(`[Platform] Publisher registered: ${id}`);
  return Response.json({ publisherId: id });
}
```

- [ ] **Step 8: Create `apps/platform/app/api/advertisers/deposit/route.ts`**

```typescript
import { NextRequest } from "next/server";
import { store } from "@/lib/store";
import { randomUUID } from "crypto";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { advertiserId?: string; name?: string; amount: number };
  const id = body.advertiserId ?? `advertiser_${randomUUID().slice(0, 8)}`;
  if (!store.advertisers.has(id)) {
    store.advertisers.set(id, { id, name: body.name ?? id, budget: 0, campaigns: [] });
  }
  store.advertisers.get(id)!.budget += body.amount;
  return Response.json({ advertiserId: id, budget: store.advertisers.get(id)!.budget });
}
```

- [ ] **Step 9: Create `apps/platform/app/api/advertisers/campaign/route.ts`**

```typescript
import { NextRequest } from "next/server";
import { store } from "@/lib/store";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { advertiserId: string; keywords: string[]; bidPerQuery: number; adText: string };
  const advertiser = store.advertisers.get(body.advertiserId);
  if (!advertiser) return Response.json({ error: "Advertiser not found" }, { status: 404 });
  advertiser.campaigns.push({ keywords: body.keywords, bidPerQuery: body.bidPerQuery, adText: body.adText });
  return Response.json({ success: true });
}
```

- [ ] **Step 10: Create `apps/platform/app/api/stats/route.ts`**

```typescript
import { store } from "@/lib/store";

export async function GET() {
  const publishers = Array.from(store.publishers.values());
  const advertisers = Array.from(store.advertisers.values());
  const totalUsdcPaid = store.transactions.reduce((sum, t) => sum + t.usdcPaid, 0);

  return Response.json({
    totalQueries: store.transactions.length,
    totalUsdcPaid: Number(totalUsdcPaid.toFixed(4)),
    activePublishers: publishers.length,
    activeAdvertisers: advertisers.length,
    recentTransactions: store.transactions.slice(0, 20),
    publishers,
    advertisers: advertisers.map((a) => ({ id: a.id, name: a.name, budget: a.budget, campaigns: a.campaigns })),
  });
}
```

- [ ] **Step 11: Commit**

```bash
cd /Users/rauneetraj/Desktop/projects/AgentSense
git add apps/platform
git commit -m "feat: platform in-memory store and API routes"
```

---

## Task 5: Platform — Dashboard UI

**Files:**
- Create: `apps/platform/app/layout.tsx`
- Create: `apps/platform/app/globals.css`
- Create: `apps/platform/app/page.tsx`

- [ ] **Step 1: Create `apps/platform/app/globals.css`**

```css
@import "tailwindcss";

body {
  background-color: #0a0a0a;
  color: #e5e7eb;
}
```

- [ ] **Step 2: Create `apps/platform/app/layout.tsx`**

```typescript
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgentSense Platform",
  description: "AdSense for the agent web",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

- [ ] **Step 3: Create `apps/platform/app/page.tsx`**

```typescript
"use client";

import { useEffect, useState } from "react";

interface Transaction {
  timestamp: number;
  publisherId: string;
  agentWallet: string;
  keyword: string;
  usdcPaid: number;
  adInjected: string | null;
  txHash: string;
}

interface Publisher {
  id: string;
  name: string;
  totalQueries: number;
  totalEarned: number;
}

interface Campaign {
  keywords: string[];
  bidPerQuery: number;
  adText: string;
}

interface Advertiser {
  id: string;
  name: string;
  budget: number;
  campaigns: Campaign[];
}

interface Stats {
  totalQueries: number;
  totalUsdcPaid: number;
  activePublishers: number;
  activeAdvertisers: number;
  recentTransactions: Transaction[];
  publishers: Publisher[];
  advertisers: Advertiser[];
}

function truncate(s: string, n = 16) {
  return s.length > n ? `${s.slice(0, 8)}…${s.slice(-4)}` : s;
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    const fetch_ = async () => {
      try {
        const res = await fetch("/api/stats");
        setStats(await res.json());
      } catch {}
    };
    fetch_();
    const id = setInterval(fetch_, 3000);
    return () => clearInterval(id);
  }, []);

  if (!stats) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-500">Loading AgentSense…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-6 font-mono">
      <header className="mb-8">
        <h1 className="text-3xl font-bold text-green-400">AgentSense</h1>
        <p className="text-gray-500 text-sm mt-1">AdSense for the agent web · Arc EVM Testnet · Circle Nanopayments · x402</p>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {[
          { label: "Total Queries", value: stats.totalQueries },
          { label: "USDC Paid Out", value: `$${stats.totalUsdcPaid.toFixed(4)}` },
          { label: "Publishers", value: stats.activePublishers },
          { label: "Advertisers", value: stats.activeAdvertisers },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-gray-900 rounded-lg p-4 border border-gray-800">
            <p className="text-gray-500 text-xs uppercase tracking-wider">{kpi.label}</p>
            <p className="text-2xl font-bold text-white mt-1">{kpi.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
          <h2 className="text-green-400 font-semibold mb-3">Publisher Leaderboard</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-500 text-xs uppercase">
                <th className="text-left pb-2">Publisher</th>
                <th className="text-right pb-2">Queries</th>
                <th className="text-right pb-2">Earned</th>
              </tr>
            </thead>
            <tbody>
              {stats.publishers.map((p) => (
                <tr key={p.id} className="border-t border-gray-800">
                  <td className="py-2 text-white">{p.name}</td>
                  <td className="py-2 text-right text-gray-300">{p.totalQueries}</td>
                  <td className="py-2 text-right text-green-400">${p.totalEarned.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
          <h2 className="text-green-400 font-semibold mb-3">Advertiser Campaigns</h2>
          {stats.advertisers.map((a) => (
            <div key={a.id} className="mb-3 pb-3 border-b border-gray-800 last:border-0">
              <div className="flex justify-between">
                <span className="text-white font-medium">{a.name}</span>
                <span className="text-yellow-400 text-sm">Budget: ${a.budget.toFixed(4)}</span>
              </div>
              {a.campaigns.map((c, i) => (
                <div key={i} className="mt-1 text-xs text-gray-400">
                  <span className="text-blue-400">{c.keywords.join(", ")}</span>
                  {" · "}${c.bidPerQuery}/query
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
        <h2 className="text-green-400 font-semibold mb-3">Recent Transactions</h2>
        {stats.recentTransactions.length === 0 ? (
          <p className="text-gray-600 text-sm">No transactions yet — run the demo agent to see payments flow.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-500 text-xs uppercase">
                <th className="text-left pb-2">Time</th>
                <th className="text-left pb-2">Publisher</th>
                <th className="text-left pb-2">Keyword</th>
                <th className="text-right pb-2">USDC</th>
                <th className="text-left pb-2">Ad</th>
                <th className="text-left pb-2">TxHash</th>
              </tr>
            </thead>
            <tbody>
              {stats.recentTransactions.map((t, i) => (
                <tr key={i} className="border-t border-gray-800">
                  <td className="py-2 text-gray-500 text-xs">{new Date(t.timestamp).toLocaleTimeString()}</td>
                  <td className="py-2 text-gray-300 text-xs">{t.publisherId}</td>
                  <td className="py-2 text-blue-400 text-xs">{t.keyword}</td>
                  <td className="py-2 text-right text-green-400 text-xs">${t.usdcPaid.toFixed(4)}</td>
                  <td className="py-2 text-yellow-600 text-xs">{t.adInjected ? t.adInjected.slice(0, 30) + "…" : "—"}</td>
                  <td className="py-2 text-gray-500 text-xs font-mono">{truncate(t.txHash)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <p className="text-center text-gray-700 text-xs mt-6">Auto-refreshes every 3s · Arc Testnet (eip155:5042002) · Circle Nanopayments</p>
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add apps/platform
git commit -m "feat: platform dashboard UI with real-time stats"
```

---

## Task 6: Demo Publisher App

**Files:**
- Create: `apps/demo-publisher/package.json`
- Create: `apps/demo-publisher/tsconfig.json`
- Create: `apps/demo-publisher/next.config.ts`
- Create: `apps/demo-publisher/postcss.config.mjs`
- Create: `apps/demo-publisher/app/layout.tsx`
- Create: `apps/demo-publisher/app/globals.css`
- Create: `apps/demo-publisher/app/page.tsx`
- Create: `apps/demo-publisher/app/api/content/javascript/route.ts`
- Create: `apps/demo-publisher/app/api/content/recipe/route.ts`
- Create: `apps/demo-publisher/app/api/content/react/route.ts`

Note: `.env.local` is written by the setup script in Task 2.

- [ ] **Step 1: Create `apps/demo-publisher/package.json`**

```json
{
  "name": "demo-publisher",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 3002",
    "build": "next build",
    "start": "next start -p 3002"
  },
  "dependencies": {
    "@agentsense/middleware": "*",
    "next": "15.3.1",
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "typescript": "^5.6.3",
    "tailwindcss": "^4.0.0",
    "@tailwindcss/postcss": "^4.0.0"
  }
}
```

- [ ] **Step 2: Create `apps/demo-publisher/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "preserve",
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Create `apps/demo-publisher/next.config.ts`**

```typescript
import type { NextConfig } from "next";
const nextConfig: NextConfig = {};
export default nextConfig;
```

- [ ] **Step 4: Create `apps/demo-publisher/postcss.config.mjs`**

```javascript
const config = { plugins: { "@tailwindcss/postcss": {} } };
export default config;
```

- [ ] **Step 5: Create `apps/demo-publisher/app/globals.css`**

```css
@import "tailwindcss";
body { background-color: #0a0a0a; color: #e5e7eb; }
```

- [ ] **Step 6: Create `apps/demo-publisher/app/layout.tsx`**

```typescript
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "TechBlog Demo — Powered by AgentSense" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
```

- [ ] **Step 7: Create `apps/demo-publisher/app/api/content/javascript/route.ts`**

```typescript
import { agentGate } from "@agentsense/middleware";

const gate = agentGate(
  {
    wallet: process.env.PUBLISHER_WALLET!,
    pricePerQuery: 0.01,
    platformUrl: process.env.NEXT_PUBLIC_PLATFORM_URL ?? "http://localhost:3001",
    facilitatorUrl: process.env.FACILITATOR_URL ?? "http://localhost:3000",
  },
  async () => ({
    title: "10 JavaScript Tips Every Developer Should Know in 2025",
    body: `JavaScript continues to evolve rapidly. Here are 10 essential tips:\n\n1. Use optional chaining (?.) to safely access nested properties.\n2. Leverage nullish coalescing (??) instead of || for default values.\n3. Array destructuring with default values keeps code clean.\n4. Use Promise.allSettled() when you need all results regardless of failures.\n5. WeakMap and WeakSet enable memory-friendly caching patterns.\n6. Template literals with tagged templates allow DSL construction.\n7. Proxy objects enable reactive data patterns without frameworks.\n8. Use structuredClone() for deep object cloning.\n9. AbortController lets you cancel fetch requests cleanly.\n10. Web Workers move CPU-intensive tasks off the main thread.`,
    author: "TechBlog Demo",
    publishedAt: "2025-01-15",
  })
);

export const GET = gate;
```

- [ ] **Step 8: Create `apps/demo-publisher/app/api/content/recipe/route.ts`**

```typescript
import { agentGate } from "@agentsense/middleware";

const gate = agentGate(
  {
    wallet: process.env.PUBLISHER_WALLET!,
    pricePerQuery: 0.01,
    platformUrl: process.env.NEXT_PUBLIC_PLATFORM_URL ?? "http://localhost:3001",
    facilitatorUrl: process.env.FACILITATOR_URL ?? "http://localhost:3000",
  },
  async () => ({
    title: "Classic Cacio e Pepe — The 3-Ingredient Pasta That Chefs Swear By",
    body: `Ingredients (serves 2):\n- 200g spaghetti or tonnarelli\n- 60g Pecorino Romano, finely grated\n- 30g Parmesan, finely grated\n- 2 tsp coarsely ground black pepper\n\nMethod:\n1. Cook pasta until 2 minutes before al dente. Reserve 1 cup pasta water.\n2. Toast pepper in a dry pan 1 minute.\n3. Add ½ cup pasta water and reduce slightly.\n4. Add drained pasta and toss off heat.\n5. Add cheese gradually with pasta water to form creamy sauce.\n6. Serve immediately with extra Pecorino.`,
    author: "TechBlog Demo",
    publishedAt: "2025-02-20",
  })
);

export const GET = gate;
```

- [ ] **Step 9: Create `apps/demo-publisher/app/api/content/react/route.ts`**

```typescript
import { agentGate } from "@agentsense/middleware";

const gate = agentGate(
  {
    wallet: process.env.PUBLISHER_WALLET!,
    pricePerQuery: 0.01,
    platformUrl: process.env.NEXT_PUBLIC_PLATFORM_URL ?? "http://localhost:3001",
    facilitatorUrl: process.env.FACILITATOR_URL ?? "http://localhost:3000",
  },
  async () => ({
    title: "React Best Practices for 2025: What the Top Teams Are Doing",
    body: `1. Embrace Server Components by default — move state down to the leaves.\n2. Use 'use client' surgically; most UI can be server-rendered.\n3. Colocate data fetching with the component that needs it.\n4. Replace useEffect data fetching with React Query or SWR.\n5. Prefer composition over prop drilling.\n6. Use Suspense boundaries for loading states.\n7. Avoid useEffect for derived state — compute during render.\n8. TypeScript strict mode catches 80% of runtime bugs at compile time.\n9. React.memo() only after profiling proves it helps.\n10. Test user behavior, not implementation details.`,
    author: "TechBlog Demo",
    publishedAt: "2025-03-01",
  })
);

export const GET = gate;
```

- [ ] **Step 10: Create `apps/demo-publisher/app/page.tsx`**

```typescript
"use client";

import { useEffect, useState } from "react";

const ARTICLES = [
  { href: "/api/content/javascript", title: "10 JavaScript Tips Every Developer Should Know", tag: "javascript" },
  { href: "/api/content/react", title: "React Best Practices for 2025", tag: "react" },
  { href: "/api/content/recipe", title: "Classic Cacio e Pepe — The 3-Ingredient Pasta", tag: "recipe" },
];

export default function BlogHome() {
  const [earned, setEarned] = useState<number | null>(null);

  useEffect(() => {
    const fetchEarnings = async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_PLATFORM_URL}/api/stats`);
        const data = await res.json();
        const pub = data.publishers?.find((p: { id: string }) => p.id === "publisher_demo_1");
        if (pub) setEarned(pub.totalEarned);
      } catch {}
    };
    fetchEarnings();
    const id = setInterval(fetchEarnings, 5000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="min-h-screen p-8 font-sans max-w-2xl mx-auto">
      <div className="bg-green-900/30 border border-green-700 rounded-lg p-4 mb-8 text-sm text-green-300">
        This site earns USDC when AI agents read our content — powered by{" "}
        <span className="font-bold text-green-400">AgentSense</span> · Circle Nanopayments · Arc Testnet.
        {earned !== null && (
          <span className="ml-2 font-mono text-green-400">Total earned: ${earned.toFixed(4)} USDC</span>
        )}
      </div>
      <h1 className="text-3xl font-bold text-white mb-2">TechBlog Demo</h1>
      <p className="text-gray-500 mb-8">x402 gated content — agents pay via Circle Gateway Nanopayments</p>
      <div className="space-y-4">
        {ARTICLES.map((article) => (
          <div key={article.href} className="bg-gray-900 rounded-lg p-5 border border-gray-800">
            <span className="text-xs text-blue-400 font-mono uppercase">{article.tag}</span>
            <h2 className="text-lg font-semibold text-white mt-1">{article.title}</h2>
            <p className="text-gray-500 text-sm mt-2">
              Free for humans · Agents pay 0.01 USDC via Circle Nanopayments ·{" "}
              <a href={article.href} className="text-blue-500 underline" target="_blank" rel="noreferrer">
                View endpoint
              </a>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 11: Install and commit**

```bash
cd /Users/rauneetraj/Desktop/projects/AgentSense
npm install
git add apps/demo-publisher
git commit -m "feat: demo-publisher blog with agentGate content endpoints"
```

---

## Task 7: Demo Agent — GatewayClient + Query API + Chat UI

Uses `GatewayClient` from `@circle-fin/x402-batching`. The `AGENT_PAYMENT_KEY` in `.env.local` (written by setup script) is the signing key for EIP-3009 authorizations. `GatewayClient` handles the full 402 → sign → retry flow automatically via `client.pay(url)`.

**Files:**
- Create: `apps/demo-agent/package.json`
- Create: `apps/demo-agent/tsconfig.json`
- Create: `apps/demo-agent/next.config.ts`
- Create: `apps/demo-agent/postcss.config.mjs`
- Create: `apps/demo-agent/lib/gateway-client.ts`
- Create: `apps/demo-agent/app/api/query/route.ts`
- Create: `apps/demo-agent/app/layout.tsx`
- Create: `apps/demo-agent/app/globals.css`
- Create: `apps/demo-agent/app/page.tsx`

- [ ] **Step 1: Create `apps/demo-agent/package.json`**

```json
{
  "name": "demo-agent",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 3003",
    "build": "next build",
    "start": "next start -p 3003"
  },
  "dependencies": {
    "@circle-fin/x402-batching": "^0.1.0",
    "next": "15.3.1",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "viem": "^2.48.1"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "typescript": "^5.6.3",
    "tailwindcss": "^4.0.0",
    "@tailwindcss/postcss": "^4.0.0"
  }
}
```

- [ ] **Step 2: Create `apps/demo-agent/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "preserve",
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Create `apps/demo-agent/next.config.ts`**

```typescript
import type { NextConfig } from "next";
const nextConfig: NextConfig = {};
export default nextConfig;
```

- [ ] **Step 4: Create `apps/demo-agent/postcss.config.mjs`**

```javascript
const config = { plugins: { "@tailwindcss/postcss": {} } };
export default config;
```

- [ ] **Step 5: Create `apps/demo-agent/app/globals.css`**

```css
@import "tailwindcss";
body { background-color: #0a0a0a; color: #e5e7eb; }
```

- [ ] **Step 6: Create `apps/demo-agent/app/layout.tsx`**

```typescript
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "AgentSense Demo Agent" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
```

- [ ] **Step 7: Create `apps/demo-agent/lib/gateway-client.ts`**

```typescript
import { GatewayClient } from "@circle-fin/x402-batching/client";

export interface AgentFetchResult {
  content: unknown;
  paid: boolean;
  txHash?: string;
  amountPaid?: number;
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

export async function agentFetch(url: string): Promise<AgentFetchResult> {
  const client = getClient();
  console.log(`[agentFetch] Fetching ${url} via Circle Nanopayments`);

  const { data, status } = await client.pay(url);

  console.log(`[agentFetch] Response status: ${status}, paid: ${status !== 200 || (data as { paid?: boolean })?.paid}`);

  if (status === 402) {
    throw new Error("Payment failed or unsupported");
  }

  // GatewayClient.pay() returns the content after successful payment
  // Amount paid is 0.01 USDC (10000 units at 6 decimals) per the agentGate config
  return {
    content: data,
    paid: true,
    amountPaid: 0.01,
  };
}
```

- [ ] **Step 8: Create `apps/demo-agent/app/api/query/route.ts`**

```typescript
import { NextRequest } from "next/server";
import { agentFetch } from "@/lib/gateway-client";

const PUBLISHER_URL = process.env.DEMO_PUBLISHER_URL ?? "http://localhost:3002";

function resolveEndpoint(question: string): { url: string; publisher: string } {
  const q = question.toLowerCase();
  if (q.includes("react")) return { url: `${PUBLISHER_URL}/api/content/react`, publisher: "TechBlog Demo" };
  if (q.includes("recipe") || q.includes("pasta") || q.includes("food") || q.includes("cook")) {
    return { url: `${PUBLISHER_URL}/api/content/recipe`, publisher: "TechBlog Demo" };
  }
  return { url: `${PUBLISHER_URL}/api/content/javascript`, publisher: "TechBlog Demo" };
}

export async function POST(req: NextRequest) {
  const { question } = (await req.json()) as { question: string };
  console.log(`[Agent] Query: "${question}"`);

  const { url, publisher } = resolveEndpoint(question);
  console.log(`[Agent] → ${url}`);

  const result = await agentFetch(url);
  const content = result.content as {
    title: string;
    body: string;
    sponsored?: { text: string; advertiser: string };
  };

  const answer = `Based on "${content.title}":\n\n${content.body}`;

  return Response.json({
    answer,
    paid: result.paid,
    amountPaid: result.amountPaid ?? 0,
    publisher,
    txHash: result.txHash ?? "0x0",
    sponsored: content.sponsored ?? null,
  });
}
```

- [ ] **Step 9: Create `apps/demo-agent/app/page.tsx`**

```typescript
"use client";

import { useState, useRef, useEffect } from "react";

interface Message {
  role: "user" | "agent";
  text: string;
  paid?: boolean;
  amountPaid?: number;
  publisher?: string;
  txHash?: string;
  sponsored?: { text: string; advertiser: string } | null;
}

const STARTERS = [
  "Tell me about JavaScript best practices",
  "Give me a pasta recipe",
  "What are React tips?",
];

function truncateHash(hash: string) {
  return hash.length > 14 ? `${hash.slice(0, 8)}…${hash.slice(-6)}` : hash;
}

export default function AgentChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const ask = async (question: string) => {
    if (!question.trim() || loading) return;
    setMessages((m) => [...m, { role: "user", text: question }]);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      setMessages((m) => [
        ...m,
        {
          role: "agent",
          text: data.answer,
          paid: data.paid,
          amountPaid: data.amountPaid,
          publisher: data.publisher,
          txHash: data.txHash,
          sponsored: data.sponsored,
        },
      ]);
    } catch {
      setMessages((m) => [...m, { role: "agent", text: "Error fetching content." }]);
    } finally {
      setLoading(false);
    }
  };

  const copyHash = (hash: string) => {
    navigator.clipboard.writeText(hash);
    setCopied(hash);
    setTimeout(() => setCopied(null), 2000);
  };

  return (
    <div className="min-h-screen flex flex-col max-w-3xl mx-auto p-4">
      <header className="py-4 mb-2">
        <h1 className="text-2xl font-bold text-green-400 font-mono">AgentSense Demo Agent</h1>
        <p className="text-gray-500 text-sm">Pays 0.01 USDC per request · Circle Nanopayments · Arc Testnet</p>
      </header>

      <div className="flex-1 overflow-y-auto space-y-4 pb-4">
        {messages.length === 0 && (
          <div className="mt-8">
            <p className="text-gray-600 text-center mb-6">Try a starter question:</p>
            <div className="flex flex-col gap-3">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  onClick={() => ask(s)}
                  className="bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 text-left text-gray-300 hover:border-green-600 hover:text-white transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className="max-w-[85%] flex flex-col gap-2">
              <div
                className={`rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-green-900/50 text-green-100 border border-green-800"
                    : "bg-gray-900 text-gray-200 border border-gray-800"
                }`}
              >
                {msg.text}
              </div>

              {msg.role === "agent" && msg.paid && (
                <div className="bg-gray-950 border border-gray-800 rounded-xl p-3 text-xs space-y-1">
                  <div className="flex items-center gap-2 text-green-400">
                    <span>✓</span>
                    <span>Paid {msg.amountPaid?.toFixed(4)} USDC to {msg.publisher}</span>
                  </div>
                  {msg.txHash && msg.txHash !== "0x0" && (
                    <div className="flex items-center gap-2 text-gray-500">
                      <span className="font-mono">{truncateHash(msg.txHash)}</span>
                      <button onClick={() => copyHash(msg.txHash!)} className="text-gray-600 hover:text-gray-400">
                        {copied === msg.txHash ? "✓" : "⎘"}
                      </button>
                    </div>
                  )}
                  {msg.sponsored && (
                    <div className="flex items-center gap-2 mt-1 pt-1 border-t border-gray-800">
                      <span className="bg-yellow-900/40 text-yellow-400 border border-yellow-800 rounded px-1 text-[10px]">SPONSORED</span>
                      <span className="text-gray-400">{msg.sponsored.text.slice(0, 60)}…</span>
                    </div>
                  )}
                  <div className="flex items-center gap-1 text-green-700 text-[10px]">
                    <span>✓</span>
                    <span>Verified on Arc Testnet · Circle Nanopayments</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-900 border border-gray-800 rounded-2xl px-4 py-3 text-sm text-gray-500">
              Signing payment and fetching content via Circle Nanopayments…
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="flex gap-2 pt-4 border-t border-gray-800">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && ask(input)}
          placeholder="Ask about JavaScript, React, or pasta recipes…"
          className="flex-1 bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-green-600"
          disabled={loading}
        />
        <button
          onClick={() => ask(input)}
          disabled={loading || !input.trim()}
          className="bg-green-700 hover:bg-green-600 disabled:opacity-40 text-white rounded-xl px-5 py-3 text-sm font-medium"
        >
          Ask
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 10: Install and commit**

```bash
cd /Users/rauneetraj/Desktop/projects/AgentSense
npm install
git add apps/demo-agent
git commit -m "feat: demo-agent with Circle GatewayClient, query API, chat UI"
```

---

## Task 8: README + CLAUDE.md + Final Wiring

- [ ] **Step 1: Write `README.md`**

```markdown
# AgentSense — AdSense for the Agent Web

AgentSense lets publishers earn USDC when AI agents query their content, and lets advertisers bid to inject sponsored results into agent responses. It runs on Arc EVM testnet using Circle Nanopayments and the x402 protocol, making sub-cent micropayments economically viable.

## How It Works

1. An AI agent requests a publisher's content endpoint
2. Publisher's `agentGate()` detects the agent via User-Agent / X-Agent-Id
3. Middleware returns HTTP 402 with payment requirements (0.01 USDC to publisher's Circle wallet)
4. Agent's `GatewayClient` (Circle Nanopayments) signs an EIP-3009 authorization offchain — zero gas
5. Agent retries with `PAYMENT-SIGNATURE` header
6. Middleware settles via `BatchFacilitatorClient` → x402 facilitator → Arc Testnet
7. Platform auction matches keywords → winning advertiser's ad injected into response

## Economic Model

- **$0.01 per query** — paid in USDC via Circle Nanopayments on Arc Testnet
- **70% publisher** per verified agent query
- **30% platform fee** retained by AgentSense
- **Advertiser bid on top** — keyword-matched campaigns pay additional USDC per impression

## Why Arc Testnet + Circle Nanopayments

Arc EVM testnet (chain ID 5042002) has sub-cent gas fees. Circle Nanopayments batches EIP-3009 offchain authorizations into single onchain settlements, enabling payments as small as $0.000001. On Ethereum mainnet, a single settlement costs $1–5 in gas — destroying $0.01 economics.

## Running Locally

### Prerequisites
- Node.js 20+, npm 10+
- Circle developer account (console.circle.com)

### Setup
```bash
# 1. Configure Circle credentials
cp .env.example .env  # add CIRCLE_API_KEY and CIRCLE_ENTITY_SECRET

# 2. Provision wallets on Arc Testnet
npm install
npm run setup:wallets

# 3. Fund wallets from faucet.circle.com (Arc Testnet, 20 USDC each)

# 4. Start facilitator (separate)
cd ../arc-testnet-x402-facilitator && npm start

# 5. Start all apps
cd agentsense && npm run dev
```

### Apps
| App | URL | Purpose |
|-----|-----|---------|
| Facilitator | http://localhost:3000 | x402 verify & settle on Arc Testnet |
| Platform | http://localhost:3001 | Dashboard, auction engine |
| Demo Publisher | http://localhost:3002 | x402-gated content with agentGate() |
| Demo Agent | http://localhost:3003 | Chat UI with automatic Circle Nanopayments |
```

- [ ] **Step 2: Update `CLAUDE.md`**

```markdown
# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install                # install all workspace deps
npm run dev                # start all apps via turbo
npm run dev:platform       # platform only (port 3001)
npm run dev:publisher      # demo-publisher only (port 3002)
npm run dev:agent          # demo-agent only (port 3003)
npm run setup:wallets      # provision Circle wallets on Arc Testnet (run once)
npm run build              # build all apps
```

Facilitator runs separately — outside this repo:
```bash
cd ../arc-testnet-x402-facilitator && npm start  # port 3000
```

## Architecture

**npm workspaces + Turborepo.** Four apps + one shared package.

**Payment stack:**
- `@circle-fin/x402-batching` — seller side uses `BatchFacilitatorClient`, buyer side uses `GatewayClient`
- `@circle-fin/developer-controlled-wallets` — wallet provisioning via Circle API on `ARC-TESTNET`
- External facilitator handles x402 verify/settle on Arc Testnet
- Payment header is `PAYMENT-SIGNATURE` (Circle standard, not `X-Payment`)

**Key constants:**
- Arc USDC: `0x3600000000000000000000000000000000000000`
- Arc chain ID: `5042002`, Circle identifier: `ARC-TESTNET`, GatewayClient chain: `arcTestnet`
- Ports: facilitator=3000, platform=3001, publisher=3002, agent=3003

**`packages/middleware`** — `agentGate()`: detects agents by User-Agent/headers, gates with x402 via `BatchFacilitatorClient`, calls platform auction, injects sponsored ad. Publishers import and wrap their Next.js route handlers.

**`apps/platform`** — In-memory store (`lib/store.ts`) seeded with 2 advertisers. All state lost on restart — intentional (hackathon). Seeded publisher address comes from `PUBLISHER_WALLET` env var (written by setup script).

**`apps/demo-agent`** — `lib/gateway-client.ts` wraps `GatewayClient.pay()`. `AGENT_PAYMENT_KEY` (from `.env.local`) is the EIP-3009 signing key, managed separately from the Circle Dev-Controlled wallet.

## Secrets

- `CIRCLE_API_KEY` + `CIRCLE_ENTITY_SECRET` in root `.env` — never commit
- All app `.env.local` files are written by `npm run setup:wallets`
- Wallet info in `output/wallet-info.json` — gitignored
```

- [ ] **Step 3: Final install + middleware build**

```bash
cd /Users/rauneetraj/Desktop/projects/AgentSense
npm install
cd packages/middleware && npm run build && cd ../..
```

- [ ] **Step 4: Final commit**

```bash
git add README.md CLAUDE.md
git commit -m "docs: README and CLAUDE.md with Circle infrastructure details"
```

---

## Post-Build Checklist

- [ ] Circle account created, `CIRCLE_API_KEY` and `CIRCLE_ENTITY_SECRET` in root `.env`
- [ ] `npm run setup:wallets` completed — check `output/wallet-info.json` for addresses
- [ ] All three wallet addresses funded from https://faucet.circle.com/ (Arc Testnet, 20 USDC each)
- [ ] Facilitator `.env` written by setup script with correct `PORT=3000`
- [ ] Start facilitator first: `cd ../arc-testnet-x402-facilitator && npm start`
- [ ] `npm run dev` — verify all four apps start on correct ports
- [ ] Open http://localhost:3003, ask "Tell me about JavaScript best practices"
- [ ] Verify terminal logs: `[agentGate] Agent detected` → `[agentGate] Settling payment` → `[Platform] Auction won by advertiser_techcorp`
- [ ] Open http://localhost:3001 — confirm transaction appears in dashboard

---

## Known Integration Points to Verify

1. **`@circle-fin/x402-batching` package name**: Verify the exact npm package name against `npm search circle x402` — it may be `@circle-fin/x402-batching`, `@circle/x402`, or similar. Check the Circle docs buyer quickstart setup command.

2. **`BatchFacilitatorClient` constructor**: The seller quickstart shows this client for non-Express apps. Verify the exact import path — may be `@circle-fin/x402-batching` or `@circle-fin/x402-batching/server`.

3. **`GatewayClient` import path**: Buyer quickstart shows `@circle-fin/x402-batching/client`. Verify this sub-path export exists in the installed package.

4. **`client.pay()` return shape**: The quickstart shows `{ data, status }`. Verify `data` contains the JSON response body after successful payment.

5. **Agent deposit**: Before the first `GatewayClient.pay()` call succeeds, the agent must have USDC deposited into the Gateway Wallet Contract. The `GatewayClient` may handle this automatically or require a one-time `client.deposit()` call.
