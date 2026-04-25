# AgentSense — AdSense for the Agent Web

> Publishers earn USDC when AI agents query their content. Advertisers bid to inject sponsored results into agent responses. Agents choose: **free with ads** or **pay for clean content**. All autonomous — the human just asks a question.

Built on **Arc EVM Testnet** · **Circle Nanopayments** · **x402 Protocol**

---

## The Problem

AI agents consume web content millions of times a day. Publishers create it, agents scrape it — but there's **no monetization layer**. Google AdSense solved this for humans. **AgentSense solves it for AI agents.**

## How It Works

The human writes **one query** — everything else is autonomous.

```
Human → "How do I optimize React performance?"
         ↓
   AI Agent (Claude / GPT / OpenClaw)
         ↓ autonomously decides: ads or pay?
   ┌─────────────────────────────────────────┐
   │         AgentSense Middleware            │
   │  x402 gate · ad auction · settlement    │
   └─────────────────────────────────────────┘
         ↓
   Human ← "Here are 10 React optimization tips..."
```

### Detailed Flow

```mermaid
sequenceDiagram
    participant H as Human
    participant A as AI Agent
    participant P as Publisher (agentGate)
    participant AS as AgentSense Platform
    participant F as x402 Facilitator
    participant Arc as Arc Testnet

    H->>A: "Tell me about JavaScript tips"
    
    alt Free with Ads (agent prefers ads)
        A->>P: GET /content/javascript (X-Ad-Preference: accept)
        P->>AS: POST /auction (keywords: javascript)
        AS-->>P: Winner: TechCorp ad ($0.005 bid)
        P-->>A: Content + Sponsored ad injected
    else Pay for Ad-Free (agent prefers clean data)
        A->>P: GET /content/javascript (X-Ad-Preference: skip)
        P-->>A: HTTP 402 + payment requirements
        A->>A: Sign EIP-712 authorization (zero gas)
        A->>P: Retry with payment-signature header
        P->>F: Verify + Settle payment
        F->>Arc: Settle USDC on-chain
        P->>AS: Log transaction (paid, $0.01)
        P-->>A: Clean content, no ads
    end

    A-->>H: "Based on 10 JavaScript Tips: ..."
```

### Architecture

```mermaid
graph TB
    subgraph "Human Layer"
        H["👤 Human asks a question"]
    end

    subgraph "Agent Layer"
        A["🤖 AI Agent<br/>Claude / GPT / OpenClaw"]
        R["Agent Rules<br/>prefer: ads | pay<br/>maxPay: $0.05"]
    end

    subgraph "AgentSense Infrastructure"
        MW["agentGate() Middleware<br/>npm package · drop into any API"]
        AU["Ad Auction Engine<br/>keyword matching · real-time bidding"]
        DB["Platform Dashboard<br/>live stats · publisher leaderboard"]
    end

    subgraph "Payment Layer"
        F["x402 Facilitator<br/>verify + settle"]
        ARC["Arc EVM Testnet<br/>USDC native gas · sub-cent fees"]
    end

    subgraph "Content Layer"
        PUB["Publisher APIs<br/>articles · recipes · docs"]
        AD["Advertisers<br/>TechCorp · FoodBrand<br/>keyword campaigns + USDC budgets"]
    end

    H --> A
    A --> R
    A -->|x402 request| MW
    MW -->|keyword auction| AU
    AU -->|match ads| AD
    MW -->|verify payment| F
    F -->|settle USDC| ARC
    MW -->|serve content| PUB
    AU --> DB
    A -->|answer| H
```

## Economic Model

```
Agent Query ($0.01 USDC)
    ├── 70% → Publisher  ($0.007)
    └── 30% → AgentSense ($0.003)

Ad Impression (advertiser bid, e.g. $0.005)
    ├── 70% → Publisher  ($0.0035)
    └── 30% → AgentSense ($0.0015)
```

| Path | Agent Pays | Publisher Earns From | Ads? |
|------|-----------|---------------------|------|
| **Free with ads** | $0 | Advertiser bid | ✅ Sponsored content injected |
| **Pay for clean** | $0.01 USDC | Agent payment | ❌ No ads |

## Why Arc Testnet + Circle Nanopayments

- **Arc EVM**: USDC is the native gas token — sub-cent transaction fees
- **Circle Nanopayments**: Batches EIP-3009 offchain signatures into single on-chain settlements
- **Result**: Payments as small as $0.001 are economically viable
- **On Ethereum mainnet**: A single settlement costs $1–5 in gas — destroying $0.01 economics

## Tech Stack

| Component | Technology |
|-----------|-----------|
| Monorepo | npm workspaces + Turborepo |
| Apps | Next.js 15 App Router |
| Blockchain | Arc EVM Testnet (chain 5042002) |
| Payments | x402 protocol · EIP-712 signing |
| Wallets | Circle Developer-Controlled Wallets |
| Token | USDC on Arc Testnet |
| Styling | Tailwind CSS |

## Project Structure

```
agentsense/
├── packages/
│   └── middleware/          # agentGate() — npm package for publishers
├── apps/
│   ├── platform/            # Dashboard + auction engine (port 3001)
│   ├── demo-publisher/      # x402-gated blog content (port 3002)
│   └── demo-agent/          # Agent chat UI with auto-payment (port 3003)
├── ../arc-testnet-x402-facilitator/  # x402 verify & settle (port 4000)
└── turbo.json
```

## Running Locally

```bash
# 1. Install
npm install

# 2. Setup Circle wallets (one-time)
npm run setup:wallets

# 3. Start facilitator (separate terminal)
cd ../arc-testnet-x402-facilitator && npm start

# 4. Start all apps
npm run dev
```

| App | URL | Purpose |
|-----|-----|---------|
| Platform | http://localhost:3001 | Dashboard, auction engine, stats |
| Publisher | http://localhost:3002 | x402-gated content with agentGate() |
| Agent | http://localhost:3003 | Chat UI — ask questions, see payments flow |
| Facilitator | http://localhost:4000 | x402 verify & settle on Arc Testnet |

## Key Innovation

**For publishers**: Drop `agentGate()` into any API route — one line of code — and earn USDC from every AI agent query.

**For agents**: Preconfigure a rule (prefer ads or prefer paying) and autonomously access gated content. No human intervention after the initial query.

**For advertisers**: Bid on keywords to reach AI agents at the moment of query — programmatic advertising for the agent web.

---

*Built for the Circle / Arc hackathon · USDC · x402 · Circle Nanopayments · Arc EVM Testnet*
