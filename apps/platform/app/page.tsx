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
  accessMode: 'ad-supported' | 'paid';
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
  totalAdSupportedQueries: number;
  totalPaidQueries: number;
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
          { label: "Ad-Supported Queries", value: stats.totalAdSupportedQueries },
          { label: "Paid Queries", value: stats.totalPaidQueries },
          { label: "USDC Paid Out", value: `$${stats.totalUsdcPaid.toFixed(4)}` },
          { label: "Publishers", value: stats.activePublishers },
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
                <th className="text-left pb-2">Mode</th>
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
                  <td className="py-2 text-xs">
                    {t.accessMode === 'ad-supported'
                      ? <span className="bg-yellow-900/40 text-yellow-400 border border-yellow-800 rounded px-1">ad</span>
                      : <span className="bg-green-900/40 text-green-400 border border-green-800 rounded px-1">paid</span>
                    }
                  </td>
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
