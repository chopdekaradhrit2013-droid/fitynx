import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../auth.js";
import { db } from "../db.js";
import {
  analyzeOutfitPhoto,
  answerFitFollowUp,
  regenerateFitUpgrades,
  rescoreOutfitPhoto,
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

// --- Public Read-Only Share & Friend Poll Routes ---

// GET /api/fitscore/share/:shareId - Fetch a public shared FitScore card or Fit Battle poll
router.get("/share/:shareId", (req, res): void => {
  const shareId = Array.isArray(req.params.shareId) ? req.params.shareId[0] : req.params.shareId;
  const shared = db.getSharedFit(shareId);
  if (!shared) {
    res.status(404).json({ error: "Shared FitScore or poll not found" });
    return;
  }
  const { userId: _omit, ...publicPayload } = shared;
  res.json({ share: publicPayload });
});

// POST /api/fitscore/share/:shareId/vote - Cast a friend vote on a shared Fit Battle poll
router.post("/share/:shareId/vote", (req, res): void => {
  const shareId = Array.isArray(req.params.shareId) ? req.params.shareId[0] : req.params.shareId;
  const label = String(req.body?.label || "").trim();
  if (!label) {
    res.status(400).json({ error: "Outfit label is required to vote." });
    return;
  }
  const updated = db.voteSharedFit(shareId, label);
  if (!updated) {
    res.status(404).json({ error: "Poll or outfit choice not found" });
    return;
  }
  const { userId: _omit, ...publicPayload } = updated;
  res.json({ share: publicPayload });
});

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

// POST /api/fitscore/rescore - Re-score an adjusted outfit photo against a prior analysis (Before vs After)
router.post("/rescore", async (req: AuthenticatedRequest, res): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { newImage, newImageThumb, previousAnalysis, wardrobeItems, saveToHistory = true } = req.body || {};
    if (!previousAnalysis || !newImage) {
      res.status(400).json({ error: "New outfit photo and prior analysis are required." });
      return;
    }

    const mergedWardrobe = mergeUserWardrobe(userId, wardrobeItems);
    const comparison = await rescoreOutfitPhoto({
      newImage,
      previousAnalysis,
      wardrobeItems: mergedWardrobe,
    });

    let record: FitScoreHistoryRecord | undefined;
    if (saveToHistory) {
      const safeThumb =
        typeof newImageThumb === "string" && newImageThumb.startsWith("data:image/") && newImageThumb.length < 450_000
          ? newImageThumb
          : typeof newImage === "string" && newImage.length < 450_000
            ? newImage
            : "";

      record = db.addFitScore({
        id: comparison.newAnalysis.id,
        userId,
        imageThumb: safeThumb,
        occasion: comparison.newAnalysis.occasion,
        stylePreference: comparison.newAnalysis.stylePreference,
        analysis: comparison.newAnalysis,
        createdAt: comparison.newAnalysis.createdAt,
      });
    }

    res.json({ comparison, record });
  } catch (err: any) {
    const status = err?.statusCode || 500;
    console.error("FitScore rescore error:", err);
    res.status(status).json({ error: err?.message || "Failed to re-score outfit" });
  }
});

// POST /api/fitscore/share - Create a public shareable FitScore card or Fit Battle friend poll
router.post("/share", (req: AuthenticatedRequest, res): void => {
  try {
    const user = req.user!;
    const { kind, occasion, stylePreference, fitscore, battle } = req.body || {};
    if (kind !== "fitscore" && kind !== "battle") {
      res.status(400).json({ error: "Share kind must be 'fitscore' or 'battle'." });
      return;
    }

    const shareId = `share_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const safeAuthor = user.name?.split(" ")[0] || "FITYNX Member";

    if (kind === "fitscore") {
      if (!fitscore || typeof fitscore.overallScore !== "number") {
        res.status(400).json({ error: "Valid FitScore payload is required." });
        return;
      }
      const created = db.addSharedFit({
        id: shareId,
        userId: user.id,
        authorName: safeAuthor,
        kind: "fitscore",
        occasion: String(occasion || "Everyday"),
        stylePreference: String(stylePreference || "Balanced"),
        createdAt: Date.now(),
        fitscore: {
          imageThumb: typeof fitscore.imageThumb === "string" && fitscore.imageThumb.length < 450_000 ? fitscore.imageThumb : "",
          overallScore: fitscore.overallScore,
          headline: String(fitscore.headline || "FitScore Verdict"),
          summaryExplanation: String(fitscore.summaryExplanation || ""),
          strengths: Array.isArray(fitscore.strengths) ? fitscore.strengths.slice(0, 5).map(String) : [],
          categories: fitscore.categories,
        },
      });
      const { userId: _omit, ...publicPayload } = created;
      res.status(201).json({ share: publicPayload });
      return;
    }

    if (!battle || !Array.isArray(battle.outfits) || battle.outfits.length < 2) {
      res.status(400).json({ error: "Valid Fit Battle payload is required." });
      return;
    }

    const votes: Record<string, number> = {};
    const sanitizedOutfits = battle.outfits.slice(0, 4).map((o: any) => {
      const label = String(o.label || "Outfit");
      votes[label] = 0;
      return {
        label,
        imageThumb: typeof o.imageThumb === "string" && o.imageThumb.length < 450_000 ? o.imageThumb : "",
        overallScore: Number(o.overallScore) || 7.5,
        aestheticTag: String(o.aestheticTag || "Styled look"),
        standoutStrength: String(o.standoutStrength || ""),
      };
    });

    const created = db.addSharedFit({
      id: shareId,
      userId: user.id,
      authorName: safeAuthor,
      kind: "battle",
      occasion: String(occasion || "Everyday"),
      stylePreference: String(stylePreference || "Balanced"),
      createdAt: Date.now(),
      battle: {
        verdictHeadline: String(battle.verdictHeadline || "Fit Battle Poll"),
        detailedComparison: String(battle.detailedComparison || ""),
        outcome: battle.outcome === "tie" ? "tie" : "winner",
        winnerLabel: battle.winnerLabel ? String(battle.winnerLabel) : null,
        outfits: sanitizedOutfits,
        votes,
      },
    });
    const { userId: _omit, ...publicPayload } = created;
    res.status(201).json({ share: publicPayload });
  } catch (err: any) {
    console.error("Create share error:", err);
    res.status(500).json({ error: err?.message || "Failed to create shareable link" });
  }
});

// DELETE /api/fitscore/history - Clear all FitScore history for authenticated user
router.delete("/history", (req: AuthenticatedRequest, res): void => {
  const userId = req.user!.id;
  db.clearFitScores(userId);
  res.json({ success: true });
});

export default router;
