import { NextResponse } from "next/server";
import { persistOffers } from "@/lib/inventory";
import { FEED_STORES, parseFeedText } from "@/lib/inventory/feed";

export const runtime = "nodejs";

/**
 * POST /api/inventory/import
 * Header: Authorization: Bearer <INVENTORY_ADMIN_TOKEN>
 * Body: { store: "home-depot"|"lowes"|..., data: "<CSV/TSV/JSON text>", dryRun?: boolean }
 * Lets you upload a catalog file downloaded from an affiliate network (Impact, Rakuten, etc.)
 * without hosting it at a URL.
 */
export async function POST(request: Request) {
  const token = process.env.INVENTORY_ADMIN_TOKEN?.trim();
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "INVENTORY_ADMIN_TOKEN is not set; import is disabled." },
      { status: 503 },
    );
  }
  if (request.headers.get("authorization") !== `Bearer ${token}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: { store?: string; data?: string; dryRun?: boolean } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }
  const cfg = FEED_STORES.find((s) => s.slug === body.store);
  if (!cfg || !body.data) {
    return NextResponse.json(
      { ok: false, error: `Provide store (${FEED_STORES.map((s) => s.slug).join(", ")}) and data.` },
      { status: 400 },
    );
  }
  try {
    const offers = parseFeedText(body.data, "", cfg);
    if (!offers.length) {
      return NextResponse.json({ ok: false, error: "Parsed 0 products." }, { status: 400 });
    }
    const persisted = body.dryRun ? 0 : await persistOffers(offers);
    return NextResponse.json({ ok: true, parsed: offers.length, persisted, sample: offers.slice(0, 3) });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Import failed" },
      { status: 400 },
    );
  }
}
