import type {
  FitBattleResult,
  FitRescoreComparison,
  FitScoreAnalysis,
  FitScoreHistoryEntry,
  FitScoreMissingPiece,
  FitScoreUpgradeItem,
  FitScoreWardrobeMatch,
  Look,
  PlanEntry,
  SharedFitRecord,
  WardrobeItem,
} from "./types";

const TOKEN_KEY = "fitynx_auth_jwt_token";

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (!token) {
      localStorage.removeItem(TOKEN_KEY);
    } else {
      localStorage.setItem(TOKEN_KEY, token);
    }
  } catch (err) {
    console.error("Failed to store auth token", err);
  }
}

export interface ExtractedGarment {
  role: "top" | "bottom" | "outerwear" | "dress" | "shoes";
  type: string;
  name: string;
  colorName: string;
  colorHex: string;
  fabric?: string;
  box2d: [number, number, number, number];
  searchQuery?: string;
}

export interface ExtractedOutfitResult {
  hasPerson: boolean;
  garments: ExtractedGarment[];
}

export interface WeatherData {
  location: string;
  coordinates: { lat: number; lon: number };
  temperatureC: number;
  temperatureF: number;
  feelsLikeC: number;
  humidity: number;
  windKmh: number;
  precipitationMm: number;
  condition: string;
  isRain: boolean;
  isSnow: boolean;
  category: "hot" | "mild" | "cool" | "cold" | "rainy";
  summary: string;
  tips: string[];
}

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

export interface MatchBuyProduct {
  id: string;
  title: string;
  brand: string;
  retailer: string;
  currentPrice: number;
  originalPrice?: number;
  currency: string;
  priceInr: number;
  discountPercent?: number;
  image: string;
  productUrl: string;
  stockStatus: "in_stock" | "out_of_stock" | "unverified";
  stockLabel: string;
  deliveryStatus: "delivery_available" | "delivery_unavailable" | "unverified";
  deliveryLabel: string;
  compatibilityScore: number;
  aiReason: string;
  sourceProvider: string;
}

export interface MatchBuyRegionInfo {
  country: string;
  countryName: string;
  postalCode?: string;
  postalValid: boolean | null;
  postalServiceable: boolean | null;
  regionLabel: string | null;
  note: string;
}

export interface ApiUser {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  provider: "email" | "google";
  createdAt: string;
  updatedAt: string;
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});

  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const url = `${API_BASE}${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = res.headers.get("content-type");
  const isJson = contentType && contentType.includes("application/json");
  const data = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const errorMsg = (typeof data === "object" && data !== null && "error" in data)
      ? String((data as { error: string }).error)
      : `Request failed with status ${res.status}`;
    throw new Error(errorMsg);
  }

  return data as T;
}

export const api = {
  async health(): Promise<{
    status: string;
    timestamp: string;
    storage?: {
      mode: "supabase_cloud" | "local_json" | "ephemeral_tmp";
      cloudConfigured: boolean;
      cloudHydrated: boolean;
      lastCloudSyncAt: number | null;
      lastCloudError: string | null;
    };
  }> {
    return request("/api/health");
  },

  auth: {
    async signup(data: { name: string; email: string; password: string }): Promise<{ user: ApiUser; token: string }> {
      const res = await request<{ user: ApiUser; token: string }>("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify(data),
      });
      setAuthToken(res.token);
      return res;
    },

    async signin(data: { email: string; password: string }): Promise<{ user: ApiUser; token: string }> {
      const res = await request<{ user: ApiUser; token: string }>("/api/auth/signin", {
        method: "POST",
        body: JSON.stringify(data),
      });
      setAuthToken(res.token);
      return res;
    },

    async googleConfig(): Promise<{ enabled: boolean; clientId: string | null }> {
      return request<{ enabled: boolean; clientId: string | null }>("/api/auth/google/config");
    },

    async google(payload: { credential?: string; accessToken?: string }): Promise<{
      user: ApiUser;
      token: string;
      isNewUser?: boolean;
    }> {
      const res = await request<{ user: ApiUser; token: string; isNewUser?: boolean }>("/api/auth/google", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      return res;
    },

    async updateProfile(updates: { name?: string; avatar?: string }): Promise<{ user: ApiUser }> {
      return request<{ user: ApiUser }>("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
    },

    async me(): Promise<{ user: ApiUser }> {
      return request<{ user: ApiUser }>("/api/auth/me");
    },

    async signout(): Promise<void> {
      try {
        await request("/api/auth/signout", { method: "POST" });
      } finally {
        setAuthToken(null);
      }
    },
  },

  wardrobe: {
    async list(): Promise<{ items: WardrobeItem[] }> {
      return request<{ items: WardrobeItem[] }>("/api/wardrobe");
    },

    async add(items: WardrobeItem | WardrobeItem[]): Promise<{ items: WardrobeItem[] }> {
      return request<{ items: WardrobeItem[] }>("/api/wardrobe", {
        method: "POST",
        body: JSON.stringify(Array.isArray(items) ? { items } : items),
      });
    },

    async update(id: string, patch: Partial<WardrobeItem>): Promise<{ item: WardrobeItem }> {
      return request<{ item: WardrobeItem }>(`/api/wardrobe/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
    },

    async delete(id: string): Promise<{ success: boolean }> {
      return request<{ success: boolean }>(`/api/wardrobe/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    },

    async wipe(): Promise<{ success: boolean }> {
      return request<{ success: boolean }>("/api/wardrobe", {
        method: "DELETE",
      });
    },
  },

  looks: {
    async list(): Promise<{ looks: Look[] }> {
      return request<{ looks: Look[] }>("/api/looks");
    },

    async save(looks: Look[]): Promise<{ looks: Look[] }> {
      return request<{ looks: Look[] }>("/api/looks", {
        method: "POST",
        body: JSON.stringify({ looks }),
      });
    },

    async toggle(id: string): Promise<{ look: Look }> {
      return request<{ look: Look }>(`/api/looks/${encodeURIComponent(id)}/toggle`, {
        method: "PATCH",
      });
    },
  },

  plans: {
    async list(): Promise<{ plans: PlanEntry[] }> {
      return request<{ plans: PlanEntry[] }>("/api/plans");
    },

    async add(plan: { id?: string; lookId: string; date: string; note?: string }): Promise<{ plan: PlanEntry }> {
      return request<{ plan: PlanEntry }>("/api/plans", {
        method: "POST",
        body: JSON.stringify(plan),
      });
    },

    async delete(id: string): Promise<{ success: boolean }> {
      return request<{ success: boolean }>(`/api/plans/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    },
  },

  lens: {
    async search(query: string): Promise<{ query: string; results: Array<{ title: string; thumbnail: string; image: string; source: string }> }> {
      return request<{ query: string; results: Array<{ title: string; thumbnail: string; image: string; source: string }> }>(
        `/api/lens/search?q=${encodeURIComponent(query)}`
      );
    },

    async searchByImage(
      image: string
    ): Promise<{
      lensUrl?: string;
      query: string;
      visualTitle?: string;
      results: Array<{ title: string; thumbnail: string; image: string; source: string }>;
    }> {
      return request<{
        lensUrl?: string;
        query: string;
        visualTitle?: string;
        results: Array<{ title: string; thumbnail: string; image: string; source: string }>;
      }>("/api/lens/search-by-image", {
        method: "POST",
        body: JSON.stringify({ image }),
      });
    },

    async proxy(url: string): Promise<{ dataUrl: string; contentType: string }> {
      return request<{ dataUrl: string; contentType: string }>(
        `/api/lens/proxy?url=${encodeURIComponent(url)}`
      );
    },
  },

  ai: {
    async status(): Promise<{ active: boolean; model: string; message: string }> {
      return request<{ active: boolean; model: string; message: string }>("/api/ai/status");
    },

    async analyze(image: string): Promise<{
      analysis: {
        name: string;
        garmentType: string;
        colorName: string;
        colorHex: string;
        fabric?: string;
        styleVibe?: string;
        searchQuery?: string;
        stylingTip?: string;
      };
    }> {
      return request("/api/ai/analyze", {
        method: "POST",
        body: JSON.stringify({ image }),
      });
    },

    async style(brief: any, items: WardrobeItem[]): Promise<{ look: any }> {
      return request("/api/ai/style", {
        method: "POST",
        body: JSON.stringify({ brief, items }),
      });
    },

    async extractOutfit(image: string): Promise<ExtractedOutfitResult> {
      return request("/api/ai/extract-outfit", {
        method: "POST",
        body: JSON.stringify({ image }),
      });
    },

    async chat(params: {
      message: string;
      history?: { role: "user" | "model"; text: string }[];
      items: WardrobeItem[];
    }): Promise<{
      reply: string;
      recommendedLook?: { title: string; itemIds: string[] };
    }> {
      return request("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },
  },

  weather: {
    async current(params?: { lat?: number; lon?: number; city?: string }): Promise<WeatherData> {
      const q = new URLSearchParams();
      if (params?.lat !== undefined) q.set("lat", String(params.lat));
      if (params?.lon !== undefined) q.set("lon", String(params.lon));
      if (params?.city) q.set("city", params.city);
      const query = q.toString() ? `?${q.toString()}` : "";
      return request<WeatherData>(`/api/weather/current${query}`);
    },
  },

  matchbuy: {
    async status(): Promise<{
      geminiActive: boolean;
      providers: { serpapiConfigured: boolean; serperConfigured: boolean; builtInRetailers: string[] };
    }> {
      return request("/api/matchbuy/status");
    },

    async recommend(params: {
      anchorItems: Array<{ id: string; name: string; type: string; colorName: string; colorHex: string; notes?: string; image?: string }>;
      wardrobeItems: Array<{ id: string; name: string; type: string; colorName: string; colorHex: string; notes?: string }>;
      occasion?: string;
      vibe?: string;
      weather?: string;
      preferredCategory?: MatchBuyCategory;
      stylePreference?: string;
    }): Promise<{ recommendation: MatchBuyRecommendation; usedAi: boolean }> {
      return request("/api/matchbuy/recommend", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    async findProducts(params: {
      recommendation: MatchBuyRecommendation;
      anchorItems: Array<{ id: string; name: string; type: string; colorName: string; colorHex: string }>;
      preferences: {
        maxBudgetInr: number;
        minBudgetInr?: number;
        country: string;
        postalCode?: string;
        category: MatchBuyCategory;
        preferredBrands?: string[];
      };
    }): Promise<{
      results: MatchBuyProduct[];
      totalDiscovered: number;
      filteredOutByBudgetCount: number;
      providersQueried: string[];
      region: MatchBuyRegionInfo;
      usedAiRanking: boolean;
    }> {
      return request("/api/matchbuy/find-products", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },
  },

  fitscore: {
    async analyze(params: {
      image: string;
      imageThumb?: string;
      occasion?: string;
      stylePreference?: string;
      wardrobeItems: Array<{ id: string; name: string; type: string; colorName: string; colorHex: string; notes?: string }>;
      saveToHistory?: boolean;
    }): Promise<{ analysis: FitScoreAnalysis; record?: FitScoreHistoryEntry }> {
      return request("/api/fitscore/analyze", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    async regenerateUpgrades(params: {
      image?: string;
      detectedPieces: string[];
      weaknesses: string[];
      previousUpgrades: string[];
      occasion: string;
      stylePreference: string;
      wardrobeItems: Array<{ id: string; name: string; type: string; colorName: string; colorHex: string; notes?: string }>;
      historyId?: string;
    }): Promise<{ upgrades: FitScoreUpgradeItem[]; wardrobeMatches: FitScoreWardrobeMatch[] }> {
      return request("/api/fitscore/regenerate-upgrades", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    async shopMissing(params: {
      missingPiece: FitScoreMissingPiece;
      detectedPieces?: string[];
      preferences?: {
        maxBudgetInr?: number;
        minBudgetInr?: number;
        country?: string;
        postalCode?: string;
        preferredBrands?: string[];
      };
    }): Promise<{
      results: MatchBuyProduct[];
      totalDiscovered: number;
      filteredOutByBudgetCount: number;
      providersQueried: string[];
      region: MatchBuyRegionInfo;
      usedAiRanking: boolean;
    }> {
      return request("/api/fitscore/shop-missing", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    async battle(params: {
      images: Array<{ label?: string; image: string }>;
      occasion?: string;
      stylePreference?: string;
    }): Promise<{ battle: FitBattleResult }> {
      return request("/api/fitscore/battle", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    async followUp(params: {
      action: "why_score" | "another_alternative" | "use_wardrobe" | "improve_further" | "try_combo" | "custom";
      question?: string;
      analysis: FitScoreAnalysis;
      selectedWardrobeItemId?: string;
      wardrobeItems: Array<{ id: string; name: string; type: string; colorName: string; colorHex: string; notes?: string }>;
    }): Promise<{ reply: string; suggestedWardrobeItemIds: string[] }> {
      return request("/api/fitscore/follow-up", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    async history(): Promise<{ history: FitScoreHistoryEntry[] }> {
      return request("/api/fitscore/history");
    },

    async deleteHistory(id: string): Promise<{ success: boolean }> {
      return request(`/api/fitscore/history/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    },

    async clearHistory(): Promise<{ success: boolean }> {
      return request("/api/fitscore/history", {
        method: "DELETE",
      });
    },

    async rescore(params: {
      newImage: string;
      newImageThumb?: string;
      previousAnalysis: FitScoreAnalysis;
      wardrobeItems: Array<{ id: string; name: string; type: string; colorName: string; colorHex: string; notes?: string }>;
      saveToHistory?: boolean;
    }): Promise<{ comparison: FitRescoreComparison; record?: FitScoreHistoryEntry }> {
      return request("/api/fitscore/rescore", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    async createShare(params: {
      kind: "fitscore" | "battle";
      occasion: string;
      stylePreference: string;
      fitscore?: {
        imageThumb: string;
        overallScore: number;
        headline: string;
        summaryExplanation: string;
        strengths: string[];
        categories: FitScoreAnalysis["categories"];
      };
      battle?: {
        verdictHeadline: string;
        detailedComparison: string;
        outcome: "winner" | "tie";
        winnerLabel: string | null;
        outfits: Array<{
          label: string;
          imageThumb: string;
          overallScore: number;
          aestheticTag: string;
          standoutStrength: string;
        }>;
      };
    }): Promise<{ share: SharedFitRecord }> {
      return request("/api/fitscore/share", {
        method: "POST",
        body: JSON.stringify(params),
      });
    },

    async getShare(shareId: string): Promise<{ share: SharedFitRecord }> {
      return request(`/api/fitscore/share/${encodeURIComponent(shareId)}`);
    },

    async voteShare(shareId: string, label: string): Promise<{ share: SharedFitRecord }> {
      return request(`/api/fitscore/share/${encodeURIComponent(shareId)}/vote`, {
        method: "POST",
        body: JSON.stringify({ label }),
      });
    },
  },
};

