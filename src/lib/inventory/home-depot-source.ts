import {
  getHomeDepotConnectionStatus,
  type HomeDepotConnectionMode,
} from "./home-depot-connection";
import { FEED_STORES, fetchFeed, rowToOffer, type FeedStoreConfig } from "./feed";
import { starterOffers } from "./starter-skus";
import type {
  InventoryOffer,
  ScrubOptions,
  StockSignal,
  StoreInventorySource,
} from "./types";

const HD: FeedStoreConfig = FEED_STORES[0];

export type HomeDepotFetchMeta = {
  mode: HomeDepotConnectionMode;
  connected: boolean;
  message: string;
};

/**
 * Home Depot inventory — ToS-safe structured feeds only.
 * Never scrapes homedepot.com HTML or bypasses bot protection.
 *
 * Priority:
 * 1. HOME_DEPOT_IMPACT_FEED_URL — Impact affiliate catalog (CSV/TSV/JSON)
 * 2. HOME_DEPOT_API_ENDPOINT + HOME_DEPOT_API_KEY — partner REST JSON
 * 3. INVENTORY_SCRUBBER_* proxy
 * 4. Curated starter SKUs
 */
export class HomeDepotInventorySource implements StoreInventorySource {
  readonly id = "home-depot";
  readonly label = "Home Depot (Impact feed / partner API / starter)";

  lastMeta: HomeDepotFetchMeta = {
    mode: "starter",
    connected: false,
    message: "Not fetched yet",
  };

  async fetchOffers(options: ScrubOptions = {}): Promise<InventoryOffer[]> {
    const status = getHomeDepotConnectionStatus();

    try {
      if (status.mode === "impact_feed") {
        const offers = await fetchFeed(HD, undefined, options.limit);
        this.lastMeta = {
          mode: "impact_feed",
          connected: true,
          message: `Impact feed returned ${offers.length} offer(s).`,
        };
        return offers;
      }

      if (status.mode === "partner_api") {
        const offers = await fetchPartnerRest(options.limit);
        this.lastMeta = {
          mode: "partner_api",
          connected: true,
          message: `Partner API returned ${offers.length} offer(s).`,
        };
        return offers;
      }

      if (status.mode === "scrubber_proxy") {
        const offers = await fetchScrubberProxy(options.limit);
        this.lastMeta = {
          mode: "scrubber_proxy",
          connected: true,
          message: `Scrubber proxy returned ${offers.length} offer(s).`,
        };
        return offers;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "HD fetch failed";
      this.lastMeta = {
        mode: "starter",
        connected: false,
        message: `Live HD fetch failed (${msg}); using starter SKUs.`,
      };
      return starterOffers("home-depot", options.limit);
    }

    this.lastMeta = {
      mode: "starter",
      connected: false,
      message: status.message,
    };
    return starterOffers("home-depot", options.limit);
  }
}

/** Minimal CSV/TSV parser (quoted fields supported). */

async function fetchPartnerRest(limit?: number): Promise<InventoryOffer[]> {
  const endpoint = process.env.HOME_DEPOT_API_ENDPOINT!.trim();
  const apiKey = process.env.HOME_DEPOT_API_KEY!.trim();
  const url = new URL(endpoint);
  if (limit) url.searchParams.set("limit", String(limit));
  url.searchParams.set("store", "home-depot");

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
      ...(process.env.HOME_DEPOT_API_HEADER_NAME && process.env.HOME_DEPOT_API_HEADER_VALUE
        ? {
            [process.env.HOME_DEPOT_API_HEADER_NAME]:
              process.env.HOME_DEPOT_API_HEADER_VALUE,
          }
        : {}),
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Home Depot partner REST HTTP ${res.status}`);

  const body = (await res.json()) as {
    items?: Array<Record<string, unknown>>;
    products?: Array<Record<string, unknown>>;
  };
  const items = body.items || body.products || [];
  const now = new Date().toISOString();
  let offers = items
    .map((item) =>
      rowToOffer(
        Object.fromEntries(
          Object.entries(item).map(([k, v]) => [k, v == null ? "" : String(v)]),
        ),
        now,
        HD,
      ),
    )
    .filter((o): o is InventoryOffer => o != null)
    .map((o) => ({
      ...o,
      raw: { ...o.raw, source: "home-depot-partner-api" },
    }));
  if (limit && limit > 0) offers = offers.slice(0, limit);
  if (!offers.length) throw new Error("Partner API returned 0 parseable items");
  return offers;
}

async function fetchScrubberProxy(limit?: number): Promise<InventoryOffer[]> {
  const apiKey = process.env.INVENTORY_SCRUBBER_API_KEY!;
  const endpoint = process.env.INVENTORY_SCRUBBER_ENDPOINT!;
  const url = new URL(endpoint);
  url.searchParams.set("store", "home-depot");
  if (limit) url.searchParams.set("limit", String(limit));

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Scrubber proxy HTTP ${res.status}`);

  const body = (await res.json()) as {
    items?: Array<{
      sku: string;
      name: string;
      price: number;
      currency?: string;
      stock_signal?: StockSignal;
      category?: string;
    }>;
  };
  const now = new Date().toISOString();
  return (body.items ?? []).map((item) => ({
    sku: item.sku,
    storeSlug: "home-depot",
    name: item.name,
    price: item.price,
    currency: item.currency ?? "USD",
    stockSignal: item.stock_signal ?? "unknown",
    fetchedAt: now,
    category: item.category,
    raw: { source: "scrubber-proxy", item },
  }));
}
