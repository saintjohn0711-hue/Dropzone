import { HomeDepotInventorySource } from "./home-depot-source";
import { ExtraFeedSource, EXTRA_FEED_STORES } from "./extra-feed-source";
import { LowesInventorySource } from "./lowes-source";
import type { InventoryOffer, ScrubOptions, StoreInventorySource } from "./types";

/**
 * Combined box-store scrubber — Home Depot + Lowe’s structured adapters.
 * Does not scrape storefront HTML; uses partner API when configured, else starter SKUs.
 */
export class BoxStoreScrubberSource implements StoreInventorySource {
  readonly id = "box-store-scrubber";
  readonly label = "Box-store inventory (Home Depot + Lowe's)";

  async fetchOffers(options: ScrubOptions = {}): Promise<InventoryOffer[]> {
    const slug = options.storeSlug;
    if (slug === "home-depot") {
      return new HomeDepotInventorySource().fetchOffers(options);
    }
    if (slug === "lowes") {
      return new LowesInventorySource().fetchOffers(options);
    }

    const extra = EXTRA_FEED_STORES.find((c) => c.slug === slug);
    if (extra) return new ExtraFeedSource(extra).fetchOffers(options);

    // Fetch full store catalogs, then apply limit on the merged list
    // (avoids returning only Home Depot when limit is small).
    const childOpts = { ...options, limit: undefined };
    const [hd, lw, ...rest] = await Promise.all([
      new HomeDepotInventorySource().fetchOffers(childOpts),
      new LowesInventorySource().fetchOffers(childOpts),
      ...EXTRA_FEED_STORES.map((c) =>
        new ExtraFeedSource(c).fetchOffers(childOpts).catch(() => [] as InventoryOffer[]),
      ),
    ]);
    let merged = [...hd, ...lw, ...rest.flat()];
    if (options.limit && options.limit > 0) {
      merged = merged.slice(0, options.limit);
    }
    return merged;
  }
}
