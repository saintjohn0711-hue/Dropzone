import { FEED_STORES, feedUrlFor, fetchFeed, type FeedStoreConfig } from "./feed";
import type { InventoryOffer, ScrubOptions, StoreInventorySource } from "./types";

/** Stores beyond Home Depot and Lowe's. Live only when their feed URL env var is set. */
export const EXTRA_FEED_STORES: FeedStoreConfig[] = FEED_STORES.slice(2);

export class ExtraFeedSource implements StoreInventorySource {
  readonly id: string;
  readonly label: string;
  constructor(private cfg: FeedStoreConfig) {
    this.id = cfg.slug;
    this.label = `${cfg.name} (affiliate / partner feed)`;
  }

  async fetchOffers(options: ScrubOptions = {}): Promise<InventoryOffer[]> {
    if (!feedUrlFor(this.cfg)) return [];
    return fetchFeed(this.cfg, undefined, options.limit);
  }
}
