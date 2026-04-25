import { store } from "@/lib/store";

export async function GET() {
  const publishers = Array.from(store.publishers.values());
  const advertisers = Array.from(store.advertisers.values());
  const totalUsdcPaid = store.transactions.reduce((sum, t) => sum + t.usdcPaid, 0);
  const totalAdSupportedQueries = publishers.reduce((sum, p) => sum + p.adSupportedQueries, 0);
  const totalPaidQueries = publishers.reduce((sum, p) => sum + p.paidQueries, 0);

  return Response.json({
    totalQueries: store.transactions.length,
    totalUsdcPaid: Number(totalUsdcPaid.toFixed(4)),
    totalAdSupportedQueries,
    totalPaidQueries,
    activePublishers: publishers.length,
    activeAdvertisers: advertisers.length,
    recentTransactions: store.transactions.slice(0, 20),
    publishers,
    advertisers: advertisers.map((a) => ({ id: a.id, name: a.name, budget: a.budget, campaigns: a.campaigns })),
  });
}
