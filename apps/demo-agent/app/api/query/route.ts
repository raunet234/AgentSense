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
  const { question, mode = "ad" } = (await req.json()) as {
    question: string;
    mode?: "ad" | "paid";
  };
  console.log(`[Agent] Query: "${question}" mode: ${mode}`);

  const { url, publisher } = resolveEndpoint(question);
  console.log(`[Agent] → ${url}`);

  let result;
  try {
    result = await agentFetch(url, mode);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[Agent] agentFetch failed (mode: ${mode}):`, msg);
    return Response.json({ error: `Payment failed: ${msg}` }, { status: 502 });
  }

  const content = result.content as {
    title: string;
    body: string;
    sponsored?: { text: string; advertiser: string };
  };

  const answer = `Based on "${content.title}":\n\n${content.body}`;

  return Response.json({
    answer,
    paid: result.paid,
    amountPaid: result.amountPaid,
    publisher,
    txHash: result.txHash,
    sponsored: content.sponsored ?? null,
  });
}
