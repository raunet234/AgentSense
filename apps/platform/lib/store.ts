export interface Publisher {
  id: string;
  name: string;
  wallet: string;
  totalQueries: number;
  totalEarned: number;
  adSupportedQueries: number;
  paidQueries: number;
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
  accessMode: 'ad-supported' | 'paid';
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
    adSupportedQueries: 0,
    paidQueries: 0,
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
