# AgentSense — "Ads or Pay" Access Model

**Date:** 2026-04-24  
**Status:** Approved  

## Overview

Replace the current double-dip model (agents pay $0.01 AND get ads) with a YouTube-style choice: agents either accept an ad and get content free, or pay $0.01 USDC for a clean ad-free response.

---

## Business Model

| Path | Trigger | Agent pays | Ad injected | Publisher earns |
|------|---------|-----------|-------------|-----------------|
| Free with ads | `X-Ad-Preference: accept` | $0 | Yes (winning bid) | 70% of advertiser bid |
| Paid ad-free | `X-Ad-Preference: skip` or `payment-signature` | $0.01 USDC | No | 70% of $0.01 |
| No preference | neither header | — | — | 402 with options |

AgentSense takes 30% in both revenue paths.

If the agent sends `X-Ad-Preference: accept` and no ad matches, content is still served free and the publisher earns $0 from that request.

Humans (non-agent requests) continue to get free access with no ads — unchanged.

---

## 402 Response Body (default path)

```json
{
  "error": "Agent detected — choose your access method",
  "options": {
    "freeWithAds": {
      "description": "Get content for free. A sponsored message will be included in the response.",
      "action": "Retry with header X-Ad-Preference: accept"
    },
    "paidAdFree": {
      "description": "Pay 0.01 USDC for clean content with no ads.",
      "action": "Retry with payment-signature header (Circle Nanopayments)",
      "paymentRequirements": { "<existing x402 payment requirements object>" }
    }
  }
}
```

---

## Changes Per File

### 1. `packages/middleware/src/index.ts`

`agentGate()` logic — three paths checked in order:

1. **Default (no `X-Ad-Preference`, no `payment-signature`):**
   - Return HTTP 402 with the options JSON above.
   - `paymentRequirements` object is the same `exact` scheme object used today.

2. **Ad-supported (`X-Ad-Preference: accept`):**
   - Skip payment entirely.
   - Call platform auction with `adMode: true`.
   - If winning ad exists: inject `sponsored: { text, advertiser }` into response.
   - If no ad matches: serve content normally with no `sponsored` field.
   - Always HTTP 200.

3. **Paid ad-free (`X-Ad-Preference: skip` OR `payment-signature` present):**
   - Require `payment-signature`. If absent, return standard x402 payment challenge (existing behavior).
   - Settle payment via `BatchFacilitatorClient` exactly as today.
   - Call platform auction with `adMode: false`.
   - Serve content with no `sponsored` field.

`AgentGateConfig` interface is unchanged.

---

### 2. `apps/platform/app/api/auction/route.ts`

**New request body field:** `adMode: boolean` (default `false`).

Revenue accounting:
- `adMode: true` → `publisherCut = winningAd.bidAmount * 0.7` (from advertiser budget). If no winning ad, `publisherCut = 0`.
- `adMode: false` → `publisherCut = usdcPaid * 0.7` (existing behavior).

Publisher stats update:
- Increment `publisher.adSupportedQueries` when `adMode: true`.
- Increment `publisher.paidQueries` when `adMode: false`.

Transaction record: add `accessMode: 'ad-supported' | 'paid'` field.

---

### 3. `apps/platform/lib/store.ts`

**`Publisher` interface additions:**
```ts
adSupportedQueries: number;  // starts at 0
paidQueries: number;         // starts at 0
```

**`Transaction` interface addition:**
```ts
accessMode: 'ad-supported' | 'paid';
```

Seed data for `publisher_demo_1`: initialise both new fields to `0`.

---

### 4. `apps/platform/app/page.tsx`

KPI grid: replace "Total Queries" with two cards:
- **Ad-Supported Queries** — sum of `publisher.adSupportedQueries` across all publishers
- **Paid Queries** — sum of `publisher.paidQueries` across all publishers

Transaction table: add **Mode** column showing a small badge (`ad` in yellow, `paid` in green).

Stats API (`/api/stats`) already returns the full Publisher object, so no route change needed as long as the TypeScript types are updated.

---

### 5. `apps/demo-agent/app/page.tsx`

Add mode toggle (two buttons) above the chat input: **Free (ads)** | **Pay $0.01 (no ads)**. Default: `'ad'`.

State: `mode: 'ad' | 'paid'`.

Pass `mode` in the `/api/query` POST body.

Message badges:
- Ad mode response: show "Free · ad-supported" badge. Show `sponsored` block if present.
- Paid mode response: show existing "Paid X USDC" + txHash badge. No `sponsored` block.

---

### 6. `apps/demo-agent/app/api/query/route.ts`

Accept `mode: 'ad' | 'paid'` from request body (default `'ad'`).

- `mode === 'ad'`: add `X-Ad-Preference: accept` header to the upstream fetch. Do not attach payment signature. Return `paid: false`.
- `mode === 'paid'`: add `X-Ad-Preference: skip` header + `payment-signature` as today. Return `paid: true`.

---

### 7. `apps/demo-publisher/app/page.tsx`

Update article card description:
> "Free for humans · Agents: free with ads, or pay 0.01 USDC for ad-free access"

Update banner text:
> "This site earns USDC when AI agents pay for ad-free access, or earns ad revenue when agents choose the free tier — powered by AgentSense · Circle Nanopayments · Arc Testnet."

---

## What Does Not Change

- Circle Nanopayments + x402 on Arc Testnet for the paid path
- Keyword auction engine and advertiser bid matching
- Human (non-agent) access: free, no ads
- Circle wallet setup, ENV vars, `BatchFacilitatorClient` import paths
- `AgentGateConfig` interface
- Facilitator server setup
