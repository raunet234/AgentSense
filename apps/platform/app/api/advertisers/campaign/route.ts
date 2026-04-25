import { NextRequest } from "next/server";
import { store } from "@/lib/store";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { advertiserId: string; keywords: string[]; bidPerQuery: number; adText: string };
  const advertiser = store.advertisers.get(body.advertiserId);
  if (!advertiser) return Response.json({ error: "Advertiser not found" }, { status: 404 });
  advertiser.campaigns.push({ keywords: body.keywords, bidPerQuery: body.bidPerQuery, adText: body.adText });
  return Response.json({ success: true });
}
