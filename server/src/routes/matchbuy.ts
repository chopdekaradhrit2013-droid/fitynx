import { Router } from "express";
import { hasConfiguredGeminiKey } from "../gemini.js";
import { verifyRegionAndPostalCode } from "../services/matchbuy/availability.js";
import {
  generateStyleGapRecommendation,
  rankAndScoreProducts,
} from "../services/matchbuy/intelligence.js";
import {
  discoverCatalogProducts,
  getShoppingProvidersStatus,
} from "../services/matchbuy/providers.js";
import {
  MATCHBUY_CATEGORIES,
  type MatchBuyCategory,
  type MatchBuyRecommendation,
  type ProductSearchPreferences,
  type StyleGapRequest,
} from "../services/matchbuy/types.js";

const router = Router();

// GET /api/matchbuy/status
router.get("/status", (_req, res): void => {
  res.json({
    geminiActive: hasConfiguredGeminiKey(),
    providers: getShoppingProvidersStatus(),
  });
});

// GET /api/matchbuy/verify-region?country=IN&postalCode=400001
router.get("/verify-region", async (req, res): Promise<void> => {
  try {
    const country = String(req.query.country || "IN");
    const postalCode = req.query.postalCode ? String(req.query.postalCode) : undefined;
    const region = await verifyRegionAndPostalCode(country, postalCode);
    res.json({ region });
  } catch (err) {
    console.error("Verify region error:", err);
    res.status(500).json({ error: "Failed to verify regional postal code" });
  }
});

// POST /api/matchbuy/recommend - Mode 1: AI Style Recommendation (no internet product search)
router.post("/recommend", async (req, res): Promise<void> => {
  try {
    const body = req.body as Partial<StyleGapRequest>;
    const anchorItems = Array.isArray(body.anchorItems) ? body.anchorItems : [];
    const wardrobeItems = Array.isArray(body.wardrobeItems) ? body.wardrobeItems : [];

    if (anchorItems.length === 0 && wardrobeItems.length === 0) {
      res.status(400).json({ error: "Provide at least one garment or wardrobe piece for MatchBuy to style." });
      return;
    }

    const result = await generateStyleGapRecommendation({
      anchorItems: anchorItems.length > 0 ? anchorItems : wardrobeItems.slice(0, 1),
      wardrobeItems,
      occasion: body.occasion,
      vibe: body.vibe,
      weather: body.weather,
      preferredCategory: body.preferredCategory || "auto",
      stylePreference: body.stylePreference,
    });

    res.json(result);
  } catch (err) {
    console.error("MatchBuy recommend error:", err);
    res.status(500).json({ error: "Failed to generate MatchBuy style recommendation" });
  }
});

// POST /api/matchbuy/find-products - Mode 2: AI Product Finder
router.post("/find-products", async (req, res): Promise<void> => {
  try {
    const {
      recommendation,
      anchorItems = [],
      preferences,
    } = req.body as {
      recommendation?: MatchBuyRecommendation;
      anchorItems?: StyleGapRequest["anchorItems"];
      preferences?: Partial<ProductSearchPreferences>;
    };

    if (!recommendation || !recommendation.summary) {
      res.status(400).json({ error: "A style recommendation is required before searching products." });
      return;
    }

    const maxBudgetInr = Number(preferences?.maxBudgetInr) || 5000;
    const minBudgetInr = preferences?.minBudgetInr ? Number(preferences.minBudgetInr) : undefined;

    if (maxBudgetInr <= 0) {
      res.status(400).json({ error: "Maximum budget must be greater than 0 INR." });
      return;
    }
    if (minBudgetInr !== undefined && minBudgetInr > maxBudgetInr) {
      res.status(400).json({ error: "Minimum budget cannot exceed maximum budget." });
      return;
    }

    const country = (preferences?.country || "IN").toUpperCase();
    const category: MatchBuyCategory = preferences?.category || recommendation.category || "auto";
    const preferredBrands = Array.isArray(preferences?.preferredBrands)
      ? preferences.preferredBrands.map(String).filter(Boolean)
      : [];

    const cleanPrefs: ProductSearchPreferences = {
      maxBudgetInr,
      minBudgetInr,
      country,
      postalCode: preferences?.postalCode?.trim() || undefined,
      category,
      preferredBrands,
    };

    // Build smart queries respecting any category override the user picked in Mode 2
    const activeCat = category === "auto" ? recommendation.category : category;
    let searchQueries = Array.isArray(recommendation.searchQueries)
      ? recommendation.searchQueries.filter(Boolean)
      : [recommendation.summary];

    if (category !== "auto" && category !== recommendation.category) {
      const catInfo = MATCHBUY_CATEGORIES[category];
      const primaryKeyword = catInfo.keywords[0];
      searchQueries = [
        `${recommendation.recommendedColor} ${primaryKeyword}`,
        `${primaryKeyword}`,
      ];
    }

    const effectiveRec: MatchBuyRecommendation = {
      ...recommendation,
      category: activeCat,
      categoryLabel: MATCHBUY_CATEGORIES[activeCat].label,
      searchQueries,
    };

    // Run regional PIN verification & multi-retailer catalog discovery concurrently
    const [region, discovery] = await Promise.all([
      verifyRegionAndPostalCode(cleanPrefs.country, cleanPrefs.postalCode),
      discoverCatalogProducts(searchQueries, cleanPrefs),
    ]);

    const ranked = await rankAndScoreProducts(
      discovery.products,
      effectiveRec,
      anchorItems,
      cleanPrefs,
      region
    );

    res.json({
      results: ranked.results,
      totalDiscovered: discovery.products.length,
      filteredOutByBudgetCount: ranked.filteredOutByBudgetCount,
      providersQueried: discovery.providersQueried,
      region,
      usedAiRanking: ranked.usedAiRanking,
    });
  } catch (err) {
    console.error("MatchBuy find-products error:", err);
    res.status(500).json({ error: "Failed to search matching products" });
  }
});

export default router;
