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
        Agents get free access with ads, or pay 0.01 USDC for ad-free content — powered by{" "}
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
              Free for humans · Agents: free with ads, or pay 0.01 USDC for ad-free access ·{" "}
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
