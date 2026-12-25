export type MatchBuyCategory =
  | "auto"
  | "tops"
  | "bottoms"
  | "jeans_trousers"
  | "shoes"
  | "jackets_outerwear"
  | "bags"
  | "jewellery"
  | "watches"
  | "belts"
  | "accessories";

export type StockAvailability = "in_stock" | "out_of_stock" | "unverified";
export type DeliveryAvailability = "delivery_available" | "delivery_unavailable" | "unverified";

export interface WardrobePieceInput {
  id: string;
  name: string;
  type: string;
  colorName: string;
  colorHex: string;
  notes?: string;
  image?: string;
}

export interface StyleGapRequest {
  anchorItems: WardrobePieceInput[];
  wardrobeItems: WardrobePieceInput[];
  occasion?: string;
  vibe?: string;
  weather?: string;
  preferredCategory?: MatchBuyCategory;
  stylePreference?: string;
}

export interface MatchBuyRecommendation {
  detectedGap: boolean;
  gapReason: string;
  summary: string;
  category: Exclude<MatchBuyCategory, "auto">;
  categoryLabel: string;
  recommendedColor: string;
  recommendedColorHex: string;
  fit: string;
  fabric: string;
  designDetails: string[];
  whyComplements: string;
  stylingSuggestions: string[];
  searchQueries: string[];
  avoidDuplicatesNote: string;
  suggestedBudgetInr?: { min?: number; max: number };
}

export interface ProductSearchPreferences {
  maxBudgetInr: number;
  minBudgetInr?: number;
  country: string; // e.g. "IN", "US", "UK", "AE", "SG"
  postalCode?: string;
  category: MatchBuyCategory;
  preferredBrands?: string[];
}

export interface RawCatalogProduct {
  id: string;
  title: string;
  brand: string;
  retailer: string;
  currentPrice: number;
  originalPrice?: number;
  currency: string;
  discountPercent?: number;
  image: string;
  productUrl: string;
  stockStatus: StockAvailability;
  stockLabel: string;
  supportedCountries: string[];
  countryCheckedViaApi?: boolean;
  categoryHint?: string;
  description?: string;
  sourceProvider: string;
}

export interface MatchBuyProductResult extends RawCatalogProduct {
  priceInr: number;
  deliveryStatus: DeliveryAvailability;
  deliveryLabel: string;
  compatibilityScore: number;
  aiReason: string;
}

export interface RegionVerification {
  country: string;
  countryName: string;
  postalCode?: string;
  postalValid: boolean | null;
  postalServiceable: boolean | null;
  regionLabel: string | null;
  note: string;
}

export const MATCHBUY_CATEGORIES: Record<Exclude<MatchBuyCategory, "auto">, { label: string; keywords: string[] }> = {
  tops: { label: "Tops & Shirts", keywords: ["top", "shirt", "t-shirt", "tee", "blouse", "sweater", "knit", "hoodie"] },
  bottoms: { label: "Bottoms & Skirts", keywords: ["bottom", "skirt", "shorts", "culotte", "skort"] },
  jeans_trousers: { label: "Jeans & Trousers", keywords: ["jeans", "trousers", "pants", "chinos", "flare", "wide leg", "denim"] },
  shoes: { label: "Shoes & Footwear", keywords: ["shoes", "sneakers", "boots", "loafers", "heels", "sandals"] },
  jackets_outerwear: { label: "Jackets & Outerwear", keywords: ["jacket", "leather jacket", "blazer", "coat", "trench", "bomber", "overshirt"] },
  bags: { label: "Bags & Totes", keywords: ["bag", "handbag", "tote", "crossbody", "shoulder bag", "backpack", "sling"] },
  jewellery: { label: "Jewellery", keywords: ["jewellery", "jewelry", "necklace", "earrings", "bracelet", "ring", "pendant", "chain"] },
  watches: { label: "Watches", keywords: ["watch", "watches", "chronograph", "timepiece", "analog watch"] },
  belts: { label: "Belts", keywords: ["belt", "leather belt", "waist belt"] },
  accessories: { label: "Accessories", keywords: ["cap", "hat", "scarf", "sunglasses", "wallet", "accessory"] },
};
