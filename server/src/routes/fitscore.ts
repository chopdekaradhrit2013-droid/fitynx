import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../auth.js";
import { db } from "../db.js";
import {
  analyzeOutfitPhoto,
  answerFitFollowUp,
  regenerateFitUpgrades,
  runFitBattle,
  type WardrobeSummaryInput,
} from "../services/fitscore/analyzer.js";
import { verifyRegionAndPostalCode } from "../services/matchbuy/availability.js";
import { rankAndScoreProducts } from "../services/matchbuy/intelligence.js";
import { discoverCatalogProducts } from "../services/matchbuy/providers.js";
import {
  MATCHBUY_CATEGORIES,
  type MatchBuyCategory,
  type MatchBuyRecommendation,
  type ProductSearchPreferences,
} from "../services/matchbuy/types.js";
import type { FitScoreHistoryRecord, FitScoreMissingPiece } from "../types.js";

const router = Router();

router.use(requireAuth);

function mergeUserWardrobe(userId: string, clientItems?: unknown): WardrobeSummaryInput[] {
  const map = new Map<string, WardrobeSummaryInput>();
  const serverItems = db.getWardrobeItems(userId);
  for (const item of serverItems) {
    map.set(item.id, {
      id: item.id,
      name: item.name,
      type: item.type,
      colorName: item.colorName,
      colorHex: item.colorHex,
      notes: item.notes,
    });
  }
  if (Array.isArray(clientItems)) {
    for (const raw of clientItems) {
      if (!raw || typeof raw !== "object") continue;
      const id = String((raw as any).id || "").trim();
      if (!id || map.has(id)) continue;
      map.set(id, {
        id,
        name: String((raw as any).name || "Wardrobe item").trim(),
        type: String((raw as any).type || "tee").trim(),
        colorName: String((raw as any).colorName || "Neutral").trim(),
        colorHex: String((raw as any).colorHex || "#333333").trim(),
        notes: String((raw as any).notes || ""),
      });
    }
  }
  return Array.from(map.values());
}

// POST /api/fitscore/analyze - Upload & analyze an outfit photograph
router.post("/analyze", async (req: AuthenticatedRequest, res): Promise<void> => {
  try {
    const userId = req.user!.id;
    const {
      image,
      imageThumb,
      occasion,
      stylePreference,
      wardrobeItems,
      saveToHistory = true,
    } = req.body || {};

    const mergedWardrobe = mergeUserWardrobe(userId, wardrobeItems);
    const analysis = await analyzeOutfitPhoto({
      image,
      occasion,
      stylePreference,
      wardrobeItems: mergedWardrobe,
    });

    let record: FitScoreHistoryRecord | undefined;
    if (saveToHistory) {
      const safeThumb =
        typeof imageThumb === "string" && imageThumb.startsWith("data:image/") && imageThumb.length < 450_000
          ? imageThumb
          : typeof image === "string" && image.length < 450_000
            ? image
            : "";

      record = db.addFitScore({
        id: analysis.id,
        userId,
        imageThumb: safeThumb,
        occasion: analysis.occasion,
        stylePreference: analysis.stylePreference,
        analysis,
        createdAt: analysis.createdAt,
      });
    }

    res.json({ analysis, record });
  } catch (err: any) {
    const status = err?.statusCode || (err?.message?.includes("image") || err?.message?.includes("format") || err?.message?.includes("large") ? 400 : 500);
    console.error("FitScore analyze error:", err);
    res.status(status).json({ error: err?.message || "Failed to analyze outfit photo" });
  }
});

// POST /api/fitscore/regenerate-upgrades - Generate fresh Upgrade My Fit suggestions
router.post("/regenerate-upgrades", async (req: AuthenticatedRequest, res): Promise<void> => {
  try {
    const userId = req.user!.id;
    const {
      image,
      detectedPieces = [],
      weaknesses = [],
      previousUpgrades = [],
      occasion = "Everyday",
      stylePreference = "Balanced",
      wardrobeItems,
      historyId,
    } = req.body || {};

    const mergedWardrobe = mergeUserWardrobe(userId, wardrobeItems);
    const result = await regenerateFitUpgrades({
      image,
      detectedPieces: Array.isArray(detectedPieces) ? detectedPieces.map(String) : [],
      weaknesses: Array.isArray(weaknesses) ? weaknesses.map(String) : [],
      previousUpgrades: Array.isArray(previousUpgrades) ? previousUpgrades.map(String) : [],
      occasion: String(occasion),
      stylePreference: String(stylePreference),
      wardrobeItems: mergedWardrobe,
    });

    if (historyId) {
      const existing = db.getFitScore(userId, String(historyId));
      if (existing) {
        db.updateFitScore(userId, String(historyId), {
          ...existing.analysis,
          upgrades: result.upgrades,
          wardrobeMatches: result.wardrobeMatches.length > 0 ? result.wardrobeMatches : existing.analysis.wardrobeMatches,
        });
      }
    }

    res.json(result);
  } catch (err: any) {
    const status = err?.statusCode || 500;
    console.error("FitScore regenerate-upgrades error:", err);
    res.status(status).json({ error: err?.message || "Failed to regenerate suggestions" });
  }
});

// POST /api/fitscore/shop-missing - Real affordable product search for missing pieces
router.post("/shop-missing", async (req: AuthenticatedRequest, res): Promise<void> => {
  try {
    const { missingPiece, detectedPieces = [], preferences } = (req.body || {}) as {
      missingPiece?: FitScoreMissingPiece;
      detectedPieces?: string[];
      preferences?: {
        maxBudgetInr?: number;
        minBudgetInr?: number;
        country?: string;
        postalCode?: string;
        preferredBrands?: string[];
      };
    };

    if (!missingPiece || !missingPiece.title) {
      res.status(400).json({ error: "A missing piece specification is required to search products." });
      return;
    }

    const category: MatchBuyCategory =
      missingPiece.category && missingPiece.category in MATCHBUY_CATEGORIES
        ? missingPiece.category
        : "accessories";

    const maxBudgetInr = Math.max(
      400,
      Number(preferences?.maxBudgetInr) || missingPiece.estimatedBudgetInr || 2500
    );
    const minBudgetInr = preferences?.minBudgetInr ? Number(preferences.minBudgetInr) : undefined;
    if (minBudgetInr !== undefined && minBudgetInr > maxBudgetInr) {
      res.status(400).json({ error: "Minimum budget cannot exceed maximum budget." });
      return;
    }

    const country = (preferences?.country || "IN").toUpperCase();
    const cleanPrefs: ProductSearchPreferences = {
      maxBudgetInr,
      minBudgetInr,
      country,
      postalCode: preferences?.postalCode?.trim() || undefined,
      category,
      preferredBrands: Array.isArray(preferences?.preferredBrands)
        ? preferences!.preferredBrands.map(String).filter(Boolean)
        : [],
    };

    const queries =
      Array.isArray(missingPiece.searchQueries) && missingPiece.searchQueries.length > 0
        ? missingPiece.searchQueries.filter(Boolean)
        : [`${missingPiece.recommendedColor} ${missingPiece.title}`.trim()];

    const activeCat = category === "auto" ? "accessories" : category;
    const rec: MatchBuyRecommendation = {
      detectedGap: true,
      gapReason: missingPiece.howItImproves,
      category: activeCat,
      categoryLabel: MATCHBUY_CATEGORIES[activeCat].label,
      summary: missingPiece.title,
      recommendedColor: missingPiece.recommendedColor || "Neutral",
      recommendedColorHex: missingPiece.colorHex || "#222222",
      fit: missingPiece.fit || "Balanced regular fit",
      fabric: "Based on visual styling compatibility",
      designDetails: [missingPiece.howItImproves],
      whyComplements: missingPiece.whyItMatches,
      stylingSuggestions: [missingPiece.howItImproves],
      searchQueries: queries,
      avoidDuplicatesNote: "Checked against your uploaded Fitynx wardrobe first.",
      suggestedBudgetInr: { min: minBudgetInr, max: maxBudgetInr },
    };

    const anchorItems = (Array.isArray(detectedPieces) ? detectedPieces : []).map((desc, idx) => ({
      id: `fit_anchor_${idx}`,
      name: String(desc),
      type: "piece",
      colorName: "",
      colorHex: "#333333",
    }));

    const [region, discovery] = await Promise.all([
      verifyRegionAndPostalCode(cleanPrefs.country, cleanPrefs.postalCode),
      discoverCatalogProducts(queries, cleanPrefs),
    ]);

    const ranked = await rankAndScoreProducts(
      discovery.products,
      rec,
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
  } catch (err: any) {
    console.error("FitScore shop-missing error:", err);
    res.status(500).json({ error: err?.message || "Failed to search matching products" });
  }
});

// POST /api/fitscore/battle - Compare 2-4 outfit photos side-by-side
router.post("/battle", async (req: AuthenticatedRequest, res): Promise<void> => {
  try {
    const { images, occasion, stylePreference } = req.body || {};
    const battle = await runFitBattle({ images, occasion, stylePreference });
    res.json({ battle });
  } catch (err: any) {
    const status = err?.statusCode || (err?.message?.includes("Battle") || err?.message?.includes("image") || err?.message?.includes("format") ? 400 : 500);
    console.error("FitScore battle error:", err);
    res.status(status).json({ error: err?.message || "Failed to run Fit Battle" });
  }
});

// POST /api/fitscore/follow-up - Interactive outfit improvement questions & swaps
router.post("/follow-up", async (req: AuthenticatedRequest, res): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { action, question, analysis, selectedWardrobeItemId, wardrobeItems } = req.body || {};
    if (!analysis || !action) {
      res.status(400).json({ error: "Analysis context and action are required." });
      return;
    }

    const mergedWardrobe = mergeUserWardrobe(userId, wardrobeItems);
    const selectedWardrobeItem = selectedWardrobeItemId
      ? mergedWardrobe.find(i => i.id === String(selectedWardrobeItemId))
      : undefined;

    const response = await answerFitFollowUp({
      action,
      question,
      analysis,
      selectedWardrobeItem,
      wardrobeItems: mergedWardrobe,
    });

    res.json(response);
  } catch (err: any) {
    const status = err?.statusCode || 500;
    console.error("FitScore follow-up error:", err);
    res.status(status).json({ error: err?.message || "Failed to process stylist follow-up" });
  }
});

// GET /api/fitscore/history - List saved FitScore analyses for authenticated user
router.get("/history", (req: AuthenticatedRequest, res): void => {
  const userId = req.user!.id;
  const history = db.getFitScores(userId);
  res.json({ history });
});

// DELETE /api/fitscore/history/:id - Delete a saved analysis & its stored photo
router.delete("/history/:id", (req: AuthenticatedRequest, res): void => {
  const userId = req.user!.id;
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const deleted = db.deleteFitScore(userId, id);
  if (!deleted) {
    res.status(404).json({ error: "Analysis record not found" });
    return;
  }
  res.json({ success: true });
});

// DELETE /api/fitscore/history - Clear all FitScore history for authenticated user
router.delete("/history", (req: AuthenticatedRequest, res): void => {
  const userId = req.user!.id;
  db.clearFitScores(userId);
  res.json({ success: true });
});

export default router;
