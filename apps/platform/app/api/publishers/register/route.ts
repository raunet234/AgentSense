import { NextRequest } from "next/server";
import { store } from "@/lib/store";
import { randomUUID } from "crypto";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { name: string; wallet: string };
  const id = `publisher_${randomUUID().slice(0, 8)}`;
  store.publishers.set(id, { id, name: body.name, wallet: body.wallet, totalQueries: 0, totalEarned: 0, adSupportedQueries: 0, paidQueries: 0 });
  console.log(`[Platform] Publisher registered: ${id}`);
  return Response.json({ publisherId: id });
}
