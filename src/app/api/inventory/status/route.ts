import { NextResponse } from "next/server";
import { FEED_STORES, feedUrlFor } from "@/lib/inventory/feed";

export const runtime = "nodejs";

/** GET — per-store feed connection status (no secrets). */
export async function GET() {
  const stores = FEED_STORES.map((s) => {
    const hdPartner =
      s.slug === "home-depot" &&
      Boolean(process.env.HOME_DEPOT_API_ENDPOINT && process.env.HOME_DEPOT_API_KEY);
    const proxy =
      Boolean(process.env.INVENTORY_SCRUBBER_ENDPOINT && process.env.INVENTORY_SCRUBBER_API_KEY) &&
      (s.slug === "home-depot" || s.slug === "lowes");
    const connected = Boolean(feedUrlFor(s)) || hdPartner || proxy;
    return {
      slug: s.slug,
      name: s.name,
      connected,
      mode: feedUrlFor(s) ? "feed" : hdPartner ? "partner_api" : proxy ? "proxy" : "starter",
      envVar: `${s.envPrefix}_FEED_URL`.replace("_FEED_FEED", "_FEED"),
    };
  });
  return NextResponse.json({
    ok: true,
    stores,
    liveCount: stores.filter((s) => s.connected).length,
    total: stores.length,
  });
}
