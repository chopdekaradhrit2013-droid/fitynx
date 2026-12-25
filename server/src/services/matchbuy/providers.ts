import { checkShopifyCountrySupport } from "./availability.js";
import type { MatchBuyCategory, ProductSearchPreferences, RawCatalogProduct, StockAvailability } from "./types.js";

const BROWSER_HEADERS = {
  Accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

const USD_TO_INR = 84;
const GBP_TO_INR = 107;
const EUR_TO_INR = 91;
const AED_TO_INR = 23;

export function toInrAmount(amount: number, currency: string): number {
  const c = currency.toUpperCase();
  if (c === "INR" || c === "₹") return Math.round(amount);
  if (c === "USD" || c === "$") return Math.round(amount * USD_TO_INR);
  if (c === "GBP" || c === "£") return Math.round(amount * GBP_TO_INR);
  if (c === "EUR" || c === "€") return Math.round(amount * EUR_TO_INR);
  if (c === "AED") return Math.round(amount * AED_TO_INR);
  return Math.round(amount);
}

export interface ProductCatalogProvider {
  id: string;
  name: string;
  supportedCountries: string[];
  categories: Array<Exclude<MatchBuyCategory, "auto">>;
  isConfigured: () => boolean;
  search: (queries: string[], prefs: ProductSearchPreferences) => Promise<RawCatalogProduct[]>;
}

interface ShopifyStoreConfig {
  id: string;
  name: string;
  baseUrl: string;
  currency: string;
  supportedCountries: string[];
  categories: Array<Exclude<MatchBuyCategory, "auto">>;
  brandAliases: string[];
}

const SHOPIFY_STORES: ShopifyStoreConfig[] = [
  {
    id: "snitch",
    name: "Snitch",
    baseUrl: "https://www.snitch.co.in",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["tops", "bottoms", "jeans_trousers", "jackets_outerwear", "shoes", "belts", "accessories"],
    brandAliases: ["snitch"],
  },
  {
    id: "rarerabbit",
    name: "Rare Rabbit / Rareism",
    baseUrl: "https://thehouseofrare.com",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["tops", "bottoms", "jeans_trousers", "jackets_outerwear", "shoes", "bags", "belts", "accessories"],
    brandAliases: ["rare rabbit", "rareism", "house of rare"],
  },
  {
    id: "freakins",
    name: "Freakins",
    baseUrl: "https://freakins.com",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["tops", "bottoms", "jeans_trousers", "jackets_outerwear"],
    brandAliases: ["freakins"],
  },
  {
    id: "bonkers",
    name: "Bonkers Corner",
    baseUrl: "https://www.bonkerscorner.com",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["tops", "bottoms", "jeans_trousers", "jackets_outerwear", "accessories"],
    brandAliases: ["bonkers", "bonkers corner"],
  },
  {
    id: "comet",
    name: "Comet",
    baseUrl: "https://www.wearcomet.com",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["shoes"],
    brandAliases: ["comet", "wearcomet"],
  },
  {
    id: "neemans",
    name: "Neeman's",
    baseUrl: "https://neemans.com",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["shoes"],
    brandAliases: ["neeman", "neemans", "neeman's"],
  },
  {
    id: "mokobara",
    name: "Mokobara",
    baseUrl: "https://mokobara.com",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["bags", "accessories"],
    brandAliases: ["mokobara"],
  },
  {
    id: "zouk",
    name: "Zouk",
    baseUrl: "https://zouk.co.in",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["bags", "shoes", "accessories"],
    brandAliases: ["zouk"],
  },
  {
    id: "chumbak",
    name: "Chumbak",
    baseUrl: "https://www.chumbak.com",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["bags", "watches", "accessories"],
    brandAliases: ["chumbak"],
  },
  {
    id: "damilano",
    name: "Da Milano",
    baseUrl: "https://www.damilano.com",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["bags", "belts", "shoes", "accessories"],
    brandAliases: ["da milano", "damilano"],
  },
  {
    id: "jokerandwitch",
    name: "Joker & Witch",
    baseUrl: "https://jokerandwitch.com",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["watches", "jewellery", "bags", "accessories"],
    brandAliases: ["joker", "joker and witch", "joker & witch"],
  },
  {
    id: "sylvi",
    name: "Sylvi",
    baseUrl: "https://sylvi.in",
    currency: "INR",
    supportedCountries: ["IN"],
    categories: ["watches"],
    brandAliases: ["sylvi"],
  },
  {
    id: "allbirds",
    name: "Allbirds",
    baseUrl: "https://www.allbirds.com",
    currency: "USD",
    supportedCountries: ["US", "CA", "GB", "UK"],
    categories: ["shoes", "tops", "jackets_outerwear"],
    brandAliases: ["allbirds"],
  },
];

function normalizeUrl(raw: string, baseUrl: string): string {
  if (!raw) return "";
  if (raw.startsWith("//")) return `https:${raw}`;
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  return `${baseUrl}${raw.startsWith("/") ? raw : `/${raw}`}`;
}

function parsePriceNumber(val: unknown): number | undefined {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const cleaned = val.replace(/[^0-9.]/g, "");
    if (!cleaned) return undefined;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/**
 * Queries a real Shopify storefront predictive search API (/search/suggest.json)
 * and verifies country support via /browsing_context_suggestions.json.
 */
async function searchShopifyStore(
  store: ShopifyStoreConfig,
  query: string,
  countryCode: string
): Promise<RawCatalogProduct[]> {
  try {
    const endpoint = `${store.baseUrl}/search/suggest.json?q=${encodeURIComponent(
      query
    )}&resources[type]=product&resources[limit]=6`;

    const [searchRes, countrySupportedViaApi] = await Promise.all([
      fetch(endpoint, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(5500) }),
      checkShopifyCountrySupport(store.baseUrl, countryCode),
    ]);

    if (!searchRes.ok) return [];
    const data = (await searchRes.json()) as {
      resources?: {
        results?: {
          products?: Array<{
            id?: number | string;
            title?: string;
            vendor?: string;
            price?: string | number;
            compare_at_price_max?: string | number;
            compare_at_price_min?: string | number;
            available?: boolean;
            image?: string;
            featured_image?: { url?: string };
            url?: string;
            type?: string;
            body?: string;
          }>;
        };
      };
    };

    const products = data?.resources?.results?.products;
    if (!Array.isArray(products)) return [];

    const out: RawCatalogProduct[] = [];
    for (const p of products) {
      const price = parsePriceNumber(p.price);
      const imageRaw = p.image || p.featured_image?.url || "";
      const image = normalizeUrl(imageRaw, store.baseUrl);
      const cleanPath = (p.url || "").split("?")[0];
      const productUrl = normalizeUrl(cleanPath, store.baseUrl);

      if (!p.title || !price || price <= 0 || !image || !productUrl) continue;

      const comparePrice = parsePriceNumber(p.compare_at_price_max) ?? parsePriceNumber(p.compare_at_price_min);
      const originalPrice = comparePrice && comparePrice > price ? comparePrice : undefined;
      const discountPercent =
        originalPrice && originalPrice > price
          ? Math.round(((originalPrice - price) / originalPrice) * 100)
          : undefined;

      const stockStatus: StockAvailability =
        p.available === true ? "in_stock" : p.available === false ? "out_of_stock" : "unverified";
      const stockLabel =
        stockStatus === "in_stock"
          ? "In stock"
          : stockStatus === "out_of_stock"
            ? "Out of stock"
            : "Availability unverified";

      const strippedDesc = (p.body || "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 180);

      out.push({
        id: `${store.id}_${p.id || cleanPath}`,
        title: p.title.trim(),
        brand: (p.vendor || store.name).trim(),
        retailer: store.name,
        currentPrice: price,
        originalPrice,
        currency: store.currency,
        discountPercent,
        image,
        productUrl,
        stockStatus,
        stockLabel,
        supportedCountries: store.supportedCountries,
        countryCheckedViaApi: countrySupportedViaApi,
        categoryHint: p.type || undefined,
        description: strippedDesc || undefined,
        sourceProvider: `shopify:${store.id}`,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Multi-brand Indian fashion catalog provider (Nykaa Fashion REST search).
 * Covers apparel, jeans, footwear, jackets, bags, belts, watches, and jewellery.
 */
const nykaaFashionProvider: ProductCatalogProvider = {
  id: "nykaa_fashion",
  name: "Nykaa Fashion",
  supportedCountries: ["IN"],
  categories: [
    "tops",
    "bottoms",
    "jeans_trousers",
    "shoes",
    "jackets_outerwear",
    "bags",
    "jewellery",
    "watches",
    "belts",
    "accessories",
  ],
  isConfigured: () => true,
  async search(queries, _prefs) {
    const results: RawCatalogProduct[] = [];
    for (const q of queries.slice(0, 2)) {
      try {
        const url = `https://www.nykaafashion.com/rest/appapi/V2/categories/products?searchTerm=${encodeURIComponent(
          q
        )}&PageSize=12`;
        const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(6500) });
        if (!res.ok) continue;

        const data = (await res.json()) as {
          response?: {
            products?: Array<{
              id?: string | number;
              title?: string;
              subTitle?: string;
              brandName?: string;
              price?: number;
              discountedPrice?: number;
              discount?: number;
              imageUrl?: string;
              actionUrl?: string;
              slug?: string;
              isOutOfStock?: number;
              categoryName?: string;
            }>;
          };
        };

        const items = data?.response?.products || [];
        for (const item of items) {
          const current = parsePriceNumber(item.discountedPrice) ?? parsePriceNumber(item.price);
          const mrp = parsePriceNumber(item.price);
          const image = item.imageUrl ? normalizeUrl(item.imageUrl, "https://www.nykaafashion.com") : "";
          const actionPath = item.actionUrl || (item.slug ? `/${item.slug}` : "");
          const productUrl = actionPath ? normalizeUrl(actionPath, "https://www.nykaafashion.com") : "";

          if (!current || current <= 0 || !image || !productUrl) continue;

          const brand = (item.brandName || item.title || "Fashion Brand").trim();
          const fullTitle = item.subTitle ? `${brand} ${item.subTitle}`.trim() : (item.title || "").trim();
          if (!fullTitle) continue;

          const originalPrice = mrp && mrp > current ? mrp : undefined;
          const discountPercent =
            typeof item.discount === "number" && item.discount > 0
              ? item.discount
              : originalPrice
                ? Math.round(((originalPrice - current) / originalPrice) * 100)
                : undefined;

          const stockStatus: StockAvailability =
            item.isOutOfStock === 0 ? "in_stock" : item.isOutOfStock === 1 ? "out_of_stock" : "unverified";

          results.push({
            id: `nykaa_${item.id || actionPath}`,
            title: fullTitle,
            brand,
            retailer: "Nykaa Fashion",
            currentPrice: current,
            originalPrice,
            currency: "INR",
            discountPercent,
            image,
            productUrl,
            stockStatus,
            stockLabel:
              stockStatus === "in_stock"
                ? "In stock"
                : stockStatus === "out_of_stock"
                  ? "Out of stock"
                  : "Availability unverified",
            supportedCountries: ["IN"],
            countryCheckedViaApi: false,
            categoryHint: item.categoryName || undefined,
            sourceProvider: "nykaa_fashion",
          });
        }
      } catch {
        // continue with other queries/providers
      }
    }
    return results;
  },
};

/**
 * Optional SerpApi Google Shopping provider (enabled when SERPAPI_API_KEY is set).
 */
const serpApiProvider: ProductCatalogProvider = {
  id: "serpapi_shopping",
  name: "Google Shopping (SerpApi)",
  supportedCountries: ["IN", "US", "GB", "UK", "AE", "SG", "CA", "AU"],
  categories: [
    "tops",
    "bottoms",
    "jeans_trousers",
    "shoes",
    "jackets_outerwear",
    "bags",
    "jewellery",
    "watches",
    "belts",
    "accessories",
  ],
  isConfigured: () => Boolean(process.env.SERPAPI_API_KEY?.trim()),
  async search(queries, prefs) {
    const apiKey = process.env.SERPAPI_API_KEY?.trim();
    if (!apiKey) return [];

    const gl = prefs.country === "UK" ? "uk" : prefs.country.toLowerCase();
    const out: RawCatalogProduct[] = [];

    for (const q of queries.slice(0, 2)) {
      try {
        const params = new URLSearchParams({
          engine: "google_shopping",
          q,
          gl,
          hl: "en",
          num: "10",
          api_key: apiKey,
        });
        const res = await fetch(`https://serpapi.com/search.json?${params.toString()}`, {
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) continue;

        const data = (await res.json()) as {
          shopping_results?: Array<{
            product_id?: string;
            title?: string;
            link?: string;
            product_link?: string;
            source?: string;
            extracted_price?: number;
            old_price?: string;
            extracted_old_price?: number;
            thumbnail?: string;
            delivery?: string;
            tag?: string;
          }>;
        };

        for (const r of data.shopping_results || []) {
          const link = r.product_link || r.link;
          if (!r.title || !link || !r.thumbnail || !r.extracted_price || r.extracted_price <= 0) continue;

          const originalPrice =
            r.extracted_old_price && r.extracted_old_price > r.extracted_price
              ? r.extracted_old_price
              : undefined;
          const discountPercent = originalPrice
            ? Math.round(((originalPrice - r.extracted_price) / originalPrice) * 100)
            : undefined;

          out.push({
            id: `serp_${r.product_id || link}`,
            title: r.title,
            brand: r.source || "Retailer",
            retailer: r.source || "Google Shopping",
            currentPrice: r.extracted_price,
            originalPrice,
            currency: prefs.country === "IN" ? "INR" : prefs.country === "US" ? "USD" : "USD",
            discountPercent,
            image: r.thumbnail,
            productUrl: link,
            stockStatus: "unverified",
            stockLabel: "Availability unverified",
            supportedCountries: [prefs.country],
            countryCheckedViaApi: false,
            description: r.delivery || r.tag || undefined,
            sourceProvider: "serpapi_shopping",
          });
        }
      } catch {
        // ignore
      }
    }
    return out;
  },
};

/**
 * Optional Serper.dev Google Shopping provider (enabled when SERPER_API_KEY is set).
 */
const serperProvider: ProductCatalogProvider = {
  id: "serper_shopping",
  name: "Google Shopping (Serper)",
  supportedCountries: ["IN", "US", "GB", "UK", "AE", "SG", "CA", "AU"],
  categories: [
    "tops",
    "bottoms",
    "jeans_trousers",
    "shoes",
    "jackets_outerwear",
    "bags",
    "jewellery",
    "watches",
    "belts",
    "accessories",
  ],
  isConfigured: () => Boolean(process.env.SERPER_API_KEY?.trim()),
  async search(queries, prefs) {
    const apiKey = process.env.SERPER_API_KEY?.trim();
    if (!apiKey) return [];

    const gl = prefs.country === "UK" ? "gb" : prefs.country.toLowerCase();
    const locationMap: Record<string, string> = {
      in: "India",
      us: "United States",
      gb: "United Kingdom",
      ae: "United Arab Emirates",
      sg: "Singapore",
      ca: "Canada",
      au: "Australia",
    };
    const out: RawCatalogProduct[] = [];

    for (const q of queries.slice(0, 2)) {
      try {
        const res = await fetch("https://google.serper.dev/shopping", {
          method: "POST",
          headers: {
            "X-API-KEY": apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            q,
            gl,
            hl: "en",
            location: locationMap[gl] || undefined,
            num: 30,
          }),
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          shopping?: Array<{
            title?: string;
            source?: string;
            link?: string;
            price?: string;
            imageUrl?: string;
            delivery?: string;
            rating?: number;
            ratingCount?: number;
          }>;
        };
        for (const r of data.shopping || []) {
          const price = parsePriceNumber(r.price);
          if (!r.title || !r.link || !r.imageUrl || !price || price <= 0) continue;
          const rawPrice = r.price || "";
          const currency = rawPrice.includes("₹")
            ? "INR"
            : rawPrice.includes("£")
              ? "GBP"
              : rawPrice.includes("€")
                ? "EUR"
                : rawPrice.includes("AED")
                  ? "AED"
                  : prefs.country === "IN"
                    ? "INR"
                    : prefs.country === "GB" || prefs.country === "UK"
                      ? "GBP"
                      : "USD";
          out.push({
            id: `serper_${r.link}`,
            title: r.title,
            brand: r.source || "Retailer",
            retailer: r.source || "Store",
            currentPrice: price,
            currency,
            image: r.imageUrl,
            productUrl: r.link,
            stockStatus: "unverified",
            stockLabel: "Availability unverified",
            supportedCountries: [prefs.country],
            countryCheckedViaApi: false,
            description: r.delivery,
            sourceProvider: "serper_shopping",
          });
        }
      } catch {
        // ignore
      }
    }
    return out;
  },
};

export function getShoppingProvidersStatus() {
  return {
    serpapiConfigured: serpApiProvider.isConfigured(),
    serperConfigured: serperProvider.isConfigured(),
    builtInRetailers: ["Nykaa Fashion", ...SHOPIFY_STORES.map(s => s.name)],
  };
}

/**
 * Selects matching retail storefront adapters based on category, country, and brand preferences,
 * then queries them in parallel and deduplicates live products.
 */
export async function discoverCatalogProducts(
  queries: string[],
  prefs: ProductSearchPreferences
): Promise<{ products: RawCatalogProduct[]; providersQueried: string[] }> {
  const cleanQueries = queries.map(q => q.trim()).filter(Boolean);
  if (cleanQueries.length === 0) return { products: [], providersQueried: [] };

  const country = (prefs.country || "IN").toUpperCase();
  const brandTerms = (prefs.preferredBrands || []).map(b => b.trim().toLowerCase()).filter(Boolean);
  const category = prefs.category === "auto" ? undefined : prefs.category;

  const tasks: Array<Promise<RawCatalogProduct[]>> = [];
  const providersQueried: string[] = [];

  // 1. Optional Google Shopping providers (if credentials configured)
  if (serpApiProvider.isConfigured()) {
    const brandQueries = brandTerms.length > 0
      ? cleanQueries.slice(0, 1).map(q => `${brandTerms[0]} ${q}`)
      : cleanQueries;
    providersQueried.push(serpApiProvider.name);
    tasks.push(serpApiProvider.search(brandQueries, prefs));
  }
  if (serperProvider.isConfigured()) {
    const serperQueries = brandTerms.length > 0
      ? cleanQueries.slice(0, 1).map(q => `${brandTerms[0]} ${q}`).concat(cleanQueries.slice(0, 1))
      : cleanQueries;
    providersQueried.push(serperProvider.name);
    tasks.push(serperProvider.search(serperQueries, prefs));
  }

  // 2. Multi-brand Indian catalog (when shopping in India or fallback discovery)
  if (country === "IN") {
    const nykaaQueries = brandTerms.length > 0
      ? [`${brandTerms[0]} ${cleanQueries[0]}`, cleanQueries[0]]
      : cleanQueries;
    providersQueried.push(nykaaFashionProvider.name);
    tasks.push(nykaaFashionProvider.search(nykaaQueries, prefs));
  }

  // 3. Select relevant Shopify D2C storefronts
  const matchingStores = SHOPIFY_STORES.filter(store => {
    const countryMatch = store.supportedCountries.includes(country) || (country !== "IN" && store.supportedCountries.includes("US"));
    if (!countryMatch) return false;
    if (brandTerms.length > 0 && store.brandAliases.some(a => brandTerms.some(bt => a.includes(bt) || bt.includes(a)))) {
      return true;
    }
    if (!category) return true;
    return store.categories.includes(category);
  });

  // Cap concurrent storefront queries to keep search fast (<3-5s)
  const selectedStores = matchingStores.slice(0, 6);
  for (const store of selectedStores) {
    providersQueried.push(store.name);
    tasks.push(searchShopifyStore(store, cleanQueries[0], country));
    if (cleanQueries[1]) {
      tasks.push(searchShopifyStore(store, cleanQueries[1], country));
    }
  }

  const settled = await Promise.allSettled(tasks);
  const combined: RawCatalogProduct[] = [];
  const seenUrls = new Set<string>();

  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    for (const item of res.value) {
      const normUrl = item.productUrl.toLowerCase();
      if (seenUrls.has(normUrl)) continue;
      seenUrls.add(normUrl);
      combined.push(item);
    }
  }

  return { products: combined, providersQueried: Array.from(new Set(providersQueried)) };
}
