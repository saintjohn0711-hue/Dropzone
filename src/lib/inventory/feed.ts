import type { InventoryOffer, StockSignal } from "./types";

export type FeedStoreConfig = {
  slug: string;
  /** SKU prefix, e.g. HD, LW */
  prefix: string;
  name: string;
  /** Env var prefix, e.g. HOME_DEPOT_IMPACT -> HOME_DEPOT_IMPACT_FEED_URL */
  envPrefix: string;
};

export const FEED_STORES: FeedStoreConfig[] = [
  { slug: "home-depot", prefix: "HD", name: "Home Depot", envPrefix: "HOME_DEPOT_IMPACT" },
  { slug: "lowes", prefix: "LW", name: "Lowe's", envPrefix: "LOWES_IMPACT" },
  { slug: "ace-hardware", prefix: "ACE", name: "Ace Hardware", envPrefix: "ACE_FEED" },
  { slug: "menards", prefix: "MEN", name: "Menards", envPrefix: "MENARDS_FEED" },
  { slug: "harbor-freight", prefix: "HF", name: "Harbor Freight", envPrefix: "HARBOR_FREIGHT_FEED" },
  { slug: "walmart", prefix: "WM", name: "Walmart", envPrefix: "WALMART_FEED" },
];

export function feedUrlFor(cfg: FeedStoreConfig): string | undefined {
  return process.env[`${cfg.envPrefix}_FEED_URL`.replace("_FEED_FEED", "_FEED")]?.trim() || undefined;
}

/** Parse a feed body (JSON array / {items|products} / CSV / TSV) into offers. */
export function parseFeedText(
  text: string,
  contentType: string,
  cfg: FeedStoreConfig,
  limit?: number,
): InventoryOffer[] {
  const now = new Date().toISOString();
  const trimmed = text.trim();
  let rows: Array<Record<string, string>>;
  if (contentType.includes("json") || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed) as
      | Record<string, unknown>[]
      | { items?: Record<string, unknown>[]; products?: Record<string, unknown>[] };
    const list = Array.isArray(parsed) ? parsed : parsed.items || parsed.products || [];
    rows = list.map((item) =>
      Object.fromEntries(
        Object.entries(item).map(([k, v]) => [k, v == null ? "" : String(v)]),
      ),
    );
  } else {
    rows = parseDelimited(text);
  }
  let offers = rows
    .map((row) => rowToOffer(row, now, cfg))
    .filter((o): o is InventoryOffer => o != null);
  if (limit && limit > 0) offers = offers.slice(0, limit);
  return offers;
}

/** Download an affiliate / partner catalog feed with optional basic or bearer auth. */
export async function fetchFeed(
  cfg: FeedStoreConfig,
  urlOverride?: string,
  limit?: number,
): Promise<InventoryOffer[]> {
  const url = (urlOverride ?? feedUrlFor(cfg))?.trim();
  if (!url) throw new Error(`${cfg.name}: no feed URL configured`);
  const headers: HeadersInit = { Accept: "application/json, text/csv, text/plain, */*" };
  const user = process.env[`${cfg.envPrefix}_USERNAME`]?.trim();
  const pass = process.env[`${cfg.envPrefix}_PASSWORD`]?.trim();
  if (user && pass) {
    headers.Authorization = `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;
  }
  const bearer = process.env[`${cfg.envPrefix}_TOKEN`]?.trim();
  if (bearer) headers.Authorization = `Bearer ${bearer}`;

  const res = await fetch(url, { headers, cache: "no-store" });
  if (!res.ok) throw new Error(`${cfg.name} feed HTTP ${res.status}`);
  const offers = parseFeedText(await res.text(), res.headers.get("content-type") || "", cfg, limit);
  if (offers.length === 0) throw new Error(`${cfg.name} feed parsed 0 products — check URL / format`);
  return offers;
}

export function mapStock(raw: string | undefined | null): StockSignal {
  const v = (raw || "").toLowerCase().replace(/\s+/g, "");
  if (!v) return "unknown";
  if (v.includes("instock") || v === "in_stock" || v === "available")
    return "in_stock";
  if (v.includes("limited")) return "limited";
  if (v.includes("low")) return "low";
  if (v.includes("outofstock") || v === "out" || v.includes("unavailable"))
    return "out";
  if (v.includes("preorder") || v.includes("backorder")) return "limited";
  return "unknown";
}

export function inferCategory(name: string, category?: string): string {
  const blob = `${category || ""} ${name}`.toLowerCase();
  if (/lumber|2x4|2x6|plywood|osb|stud|board|timber/.test(blob)) return "Lumber";
  if (/wire|romex|breaker|outlet|electrical|led|gfci/.test(blob))
    return "Electrical";
  if (/pvc|pex|pipe|valve|plumbing|sharkbite/.test(blob)) return "Plumbing";
  if (/screw|bolt|hanger|hardware|adhesive|lag/.test(blob)) return "Hardware";
  if (/paint|primer|roller|tape/.test(blob)) return "Paint";
  if (/drywall|cement|concrete|mortar|block|compound/.test(blob))
    return "Materials";
  return category?.split(/[>/]/).pop()?.trim() || "Materials";
}

export function rowToOffer(
  row: Record<string, string>,
  now: string,
  cfg: FeedStoreConfig,
): InventoryOffer | null {
  const get = (...keys: string[]) => {
    for (const key of keys) {
      const found = Object.keys(row).find(
        (k) => k.toLowerCase().replace(/[_\s]/g, "") === key.toLowerCase().replace(/[_\s]/g, ""),
      );
      if (found && row[found]?.trim()) return row[found].trim();
    }
    return "";
  };

  const sku =
    get("Sku", "SKU", "CatalogItemId", "UniqueMerchantSKU", "ProductId", "Id") ||
    "";
  const name = get("Name", "ProductName", "Title", "ItemName");
  const priceRaw = get(
    "CurrentPrice",
    "Price",
    "SalePrice",
    "Current_Price",
    "OriginalPrice",
  );
  const price = Number(String(priceRaw).replace(/[^0-9.]/g, ""));
  if (!sku || !name || !Number.isFinite(price) || price <= 0) return null;

  const stock = mapStock(
    get("StockAvailability", "Stock", "Availability", "InStock"),
  );
  const category = inferCategory(
    name,
    get("CategoryName", "Category", "CategoryPath", "PrimaryCategory"),
  );
  const img = get("ImageUrl", "Image_URL", "Image", "LargeImage");
  const currency = get("Currency") || "USD";

  return {
    sku: sku.startsWith(`${cfg.prefix}-`) ? sku : `${cfg.prefix}-${sku}`,
    storeSlug: cfg.slug,
    name,
    price,
    currency,
    stockSignal: stock,
    fetchedAt: now,
    category,
    raw: {
      source: `${cfg.slug}-feed`,
      img: img || undefined,
      eta: "45 min",
      weight: /cement|concrete|lumber|plywood|drywall|stud|block/i.test(name)
        ? "heavy"
        : /pipe|wire|paint|gallon/i.test(name)
          ? "medium"
          : "light",
      category,
      feedRow: row,
    },
  };
}

export function parseDelimited(text: string): Array<Record<string, string>> {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const delim = lines[0].includes("\t") ? "\t" : ",";
  const headers = splitLine(lines[0], delim);
  const out: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i], delim);
    if (cols.every((c) => !c.trim())) continue;
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h.trim()] = (cols[idx] ?? "").trim();
    });
    out.push(row);
  }
  return out;
}

function splitLine(line: string, delim: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQuotes = !inQuotes;
      continue;
    }
    if (ch === delim && !inQuotes) {
      result.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  result.push(cur);
  return result;
}
