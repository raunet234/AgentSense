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
    adMode?: boolean;
  };

  const {
    publisherId,
    queryKeywords,
    agentWallet = "unknown",
    txHash = "0x0",
    usdcPaid = 0.01,
    adMode = false,
  } = body;

  console.log(
    `[Platform] Auction — publisher: ${publisherId}, keywords: ${queryKeywords.join(", ")}, adMode: ${adMode}`
  );

  const publisher = store.publishers.get(publisherId);
  const kws = queryKeywords.map((k) => k.toLowerCase());

  type WinningAd = { advertiserId: string; adText: string; bidAmount: number };
  let winningAd: WinningAd | null = null;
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
    console.log(
      `[Platform] Auction won — ${winningAd.advertiserId}, bid $${winningAd.bidAmount}, budget left: $${advertiser.budget.toFixed(4)}`
    );
  }

  // Revenue split: 70% publisher, 30% AgentSense
  // adMode: publisher earns from advertiser bid (only if ad matched)
  // paid mode: publisher earns from agent payment
  const publisherCut = adMode
    ? (winningAd ? winningAd.bidAmount * 0.7 : 0)
    : usdcPaid * 0.7;

  if (publisher) {
    publisher.totalQueries += 1;
    publisher.totalEarned += publisherCut;
    if (adMode) {
      publisher.adSupportedQueries += 1;
    } else {
      publisher.paidQueries += 1;
    }
  }

  store.transactions.unshift({
    timestamp: Date.now(),
    publisherId,
    agentWallet,
    keyword: kws[kws.length - 1] ?? "unknown",
    usdcPaid: adMode ? 0 : usdcPaid,
    adInjected: winningAd?.adText ?? null,
    txHash,
    accessMode: adMode ? 'ad-supported' : 'paid',
  });
  if (store.transactions.length > 100) store.transactions.splice(100);

  console.log(
    `[Platform] Logged — publisher earned $${publisherCut.toFixed(4)} USDC (${adMode ? 'ad-supported' : 'paid'}), txHash: ${txHash}`
  );
  return Response.json({ ad: winningAd });
}
