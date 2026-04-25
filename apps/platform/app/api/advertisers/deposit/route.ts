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
