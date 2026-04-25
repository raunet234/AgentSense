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
  const [mode, setMode] = useState<"ad" | "paid">("ad");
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
        body: JSON.stringify({ question, mode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((m) => [...m, { role: "agent", text: data.error ?? "Payment failed." }]);
      } else {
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
      }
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
        <p className="text-gray-500 text-sm">Free with ads · or pay 0.01 USDC for ad-free · Circle Nanopayments · Arc Testnet</p>
      </header>

      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setMode("ad")}
          className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium border transition-colors ${
            mode === "ad"
              ? "bg-yellow-900/40 border-yellow-700 text-yellow-300"
              : "bg-gray-900 border-gray-700 text-gray-500 hover:border-gray-600"
          }`}
        >
          Free (with ads)
        </button>
        <button
          onClick={() => setMode("paid")}
          className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium border transition-colors ${
            mode === "paid"
              ? "bg-green-900/40 border-green-700 text-green-300"
              : "bg-gray-900 border-gray-700 text-gray-500 hover:border-gray-600"
          }`}
        >
          Pay $0.01 (no ads)
        </button>
      </div>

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

              {msg.role === "agent" && (
                <div className="bg-gray-950 border border-gray-800 rounded-xl p-3 text-xs space-y-1">
                  {msg.paid ? (
                    <div className="flex items-center gap-2 text-green-400">
                      <span>&#10003;</span>
                      <span>Paid {msg.amountPaid?.toFixed(4)} USDC to {msg.publisher}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-yellow-400">
                      <span>&#10003;</span>
                      <span>Free · ad-supported · {msg.publisher}</span>
                    </div>
                  )}
                  {msg.paid && msg.txHash && msg.txHash !== "0x0" && (
                    <div className="flex items-center gap-2 text-gray-500">
                      <span className="font-mono">{truncateHash(msg.txHash)}</span>
                      <button onClick={() => copyHash(msg.txHash!)} className="text-gray-600 hover:text-gray-400">
                        {copied === msg.txHash ? "copied" : "copy"}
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
                    <span>&#10003;</span>
                    <span>Arc Testnet · Circle Nanopayments</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-900 border border-gray-800 rounded-2xl px-4 py-3 text-sm text-gray-500">
              {mode === "paid" ? "Signing payment and fetching content via Circle Nanopayments…" : "Fetching content with ad-supported access…"}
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
