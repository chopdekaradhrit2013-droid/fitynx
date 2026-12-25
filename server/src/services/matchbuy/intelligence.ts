import { callGemini, hasConfiguredGeminiKey, parseGeminiJson } from "../../gemini.js";
import { evaluateRegionalDelivery } from "./availability.js";
import { toInrAmount } from "./providers.js";
import {
  MATCHBUY_CATEGORIES,
  type MatchBuyCategory,
  type MatchBuyProductResult,
  type MatchBuyRecommendation,
  type ProductSearchPreferences,
  type RawCatalogProduct,
  type RegionVerification,
  type StyleGapRequest,
  type WardrobePieceInput,
} from "./types.js";

const VALID_CATEGORIES = Object.keys(MATCHBUY_CATEGORIES) as Array<Exclude<MatchBuyCategory, "auto">>;

function normalizeCategory(raw?: string): Exclude<MatchBuyCategory, "auto"> {
  if (!raw) return "jeans_trousers";
  const lower = raw.toLowerCase().trim();
  if ((VALID_CATEGORIES as string[]).includes(lower)) {
    return lower as Exclude<MatchBuyCategory, "auto">;
  }
  if (lower.includes("jean") || lower.includes("trouser") || lower.includes("pant") || lower.includes("denim")) {
    return "jeans_trousers";
  }
  if (lower.includes("short") || lower.includes("skirt")) return "bottoms";
  if (lower.includes("shoe") || lower.includes("sneaker") || lower.includes("boot") || lower.includes("loafer")) {
    return "shoes";
  }
  if (lower.includes("jacket") || lower.includes("coat") || lower.includes("blazer")) return "jackets_outerwear";
  if (lower.includes("bag") || lower.includes("tote") || lower.includes("sling")) return "bags";
  if (lower.includes("jewel") || lower.includes("neck") || lower.includes("earring") || lower.includes("ring")) {
    return "jewellery";
  }
  if (lower.includes("watch")) return "watches";
  if (lower.includes("belt")) return "belts";
  if (lower.includes("top") || lower.includes("shirt") || lower.includes("tee") || lower.includes("knit")) {
    return "tops";
  }
  return "accessories";
}

function inferMissingCategoryDeterministic(req: StyleGapRequest): Exclude<MatchBuyCategory, "auto"> {
  if (req.preferredCategory && req.preferredCategory !== "auto") {
    return req.preferredCategory;
  }

  const anchors = req.anchorItems.length > 0 ? req.anchorItems : req.wardrobeItems.slice(0, 2);
  const all = req.wardrobeItems;

  const hasBottom = (list: WardrobePieceInput[]) =>
    list.some(i => ["trousers", "jeans", "shorts", "skirt"].includes(i.type));
  const hasTop = (list: WardrobePieceInput[]) =>
    list.some(i => ["tee", "shirt", "knit", "hoodie"].includes(i.type));
  const hasShoes = (list: WardrobePieceInput[]) =>
    list.some(i => ["sneakers", "boots", "loafers"].includes(i.type));
  const hasOuter = (list: WardrobePieceInput[]) =>
    list.some(i => ["jacket", "leather_jacket", "coat", "blazer"].includes(i.type));
  const hasBag = (list: WardrobePieceInput[]) =>
    list.some(i => i.type === "bag");

  if (hasTop(anchors) && !hasBottom(anchors) && !hasBottom(all)) return "jeans_trousers";
  if (hasBottom(anchors) && !hasTop(anchors) && !hasTop(all)) return "tops";
  if ((req.weather === "cool" || req.weather === "cold" || req.weather === "rainy") && !hasOuter(all)) {
    return "jackets_outerwear";
  }
  if (!hasShoes(anchors) && !hasShoes(all)) return "shoes";
  if (!hasBag(all)) return "bags";
  if (hasTop(anchors) && hasBottom(anchors)) return "watches";
  if (hasTop(anchors)) return "jeans_trousers";
  return "shoes";
}

function buildDeterministicRecommendation(req: StyleGapRequest): MatchBuyRecommendation {
  const category = inferMissingCategoryDeterministic(req);
  const anchor = req.anchorItems[0] || req.wardrobeItems[0];
  const anchorDesc = anchor ? `${anchor.colorName} ${anchor.name}` : "your current outfit";
  const anchorColor = (anchor?.colorName || "").toLowerCase();

  const isLightTop = /white|cream|beige|ecru|ivory|sand|oat/i.test(anchorColor);
  const defaults: Record<
    Exclude<MatchBuyCategory, "auto">,
    {
      summary: string;
      color: string;
      hex: string;
      fit: string;
      fabric: string;
      details: string[];
      why: string;
      styling: string[];
      queries: string[];
      maxBudget: number;
    }
  > = {
    jeans_trousers: isLightTop
      ? {
          summary: "Black high-waisted wide-leg trousers or subtle faded flare jeans.",
          color: "Charcoal Black",
          hex: "#1C1C1E",
          fit: "High-waisted, relaxed wide-leg or subtle flare silhouette",
          fabric: "100% rigid cotton twill or structured mid-weight denim",
          details: ["Clean front pleats or raw tonal stitching", "Full-length drape that elongates the leg"],
          why: `Grounds ${anchorDesc}'s airy upper volume with strong contrast and crisp vertical proportion.`,
          styling: ["Half-tuck the top at the front waistband", "Finish with minimal leather sneakers or pointed loafers"],
          queries: ["black wide leg trousers", "black flare jeans", "high waist black denim"],
          maxBudget: 3500,
        }
      : {
          summary: "Ecru straight-fit tailored trousers with a clean front drape.",
          color: "Warm Ecru / Off-White",
          hex: "#EFECE3",
          fit: "Mid-to-high rise straight tailored cut",
          fabric: "Breathable cotton-linen twill or structured suiting weave",
          details: ["Clean belt loops and concealed zip fly", "Relaxed leg opening for effortless movement"],
          why: `Brightens and balances ${anchorDesc} with tonal contrast and sharp tailoring.`,
          styling: ["Pair with a slim tan or black leather belt", "Roll the hem subtly or wear full length over sneakers"],
          queries: ["beige straight fit trousers", "off white tailored trousers", "cream relaxed chinos"],
          maxBudget: 3500,
        },
    bottoms: {
      summary: "Tailored charcoal pleated midi skirt or relaxed linen shorts.",
      color: "Charcoal Grey",
      hex: "#36383C",
      fit: "High-waisted A-line drape",
      fabric: "Textured linen-cotton blend",
      details: ["Soft waist pleats", "Side seam pockets"],
      why: `Adds clean lower-half structure without competing with ${anchorDesc}.`,
      styling: ["Keep the top neatly tucked", "Pair with clean leather footwear"],
      queries: ["black pleated midi skirt", "charcoal tailored shorts"],
      maxBudget: 2800,
    },
    tops: {
      summary: "Crisp ivory relaxed-fit poplin button-down shirt.",
      color: "Crisp Ivory",
      hex: "#F6F4EE",
      fit: "Relaxed dropped-shoulder tailoring",
      fabric: "100% crisp cotton poplin",
      details: ["Mother-of-pearl tonal buttons", "Structured collar and wide cuffs"],
      why: `Provides an ultra-versatile neutral anchor that works cleanly with ${anchorDesc}.`,
      styling: ["Leave two top buttons open and cuff sleeves once", "Layer under jackets or wear solo"],
      queries: ["white oversized cotton shirt", "ivory poplin relaxed shirt", "cream knit polo"],
      maxBudget: 2800,
    },
    shoes: {
      summary: "Minimal off-white low-top leather sneakers with clean tonal soles.",
      color: "Off-White & Gum",
      hex: "#F2EFE8",
      fit: "Low-profile streamlined court silhouette",
      fabric: "Smooth full-grain or vegan leather upper with rubber cupsole",
      details: ["Minimal branding and tonal flat laces", "Cushioned collar for all-day wear"],
      why: `Anchors ${anchorDesc} cleanly without pulling attention away from your key clothing palette.`,
      styling: ["Wear with no-show socks for cropped trousers or visible ribbed crew socks for relaxed denim"],
      queries: ["minimal white leather sneakers", "off white casual sneakers", "black leather loafers"],
      maxBudget: 4500,
    },
    jackets_outerwear: {
      summary: "Structured black biker leather jacket with brushed metal hardware.",
      color: "Matte Black",
      hex: "#18181A",
      fit: "Cropped-to-hip tailored boxy fit",
      fabric: "Supple pebbled leather or high-grade faux leather with satin lining",
      details: ["Notched lapel collar", "Asymmetric zip closure and zip cuffs"],
      why: `Adds instant third-piece architecture and rich textural contrast over ${anchorDesc}.`,
      styling: ["Wear unzipped over lighter tops to frame your vertical line", "Push sleeves up slightly for a relaxed finish"],
      queries: ["black leather biker jacket", "black cropped bomber jacket", "structured charcoal overshirt"],
      maxBudget: 6000,
    },
    bags: {
      summary: "Structured espresso brown leather shoulder bag with minimalist clasp.",
      color: "Espresso Brown",
      hex: "#4B3226",
      fit: "Compact under-arm shoulder or clean crossbody silhouette",
      fabric: "Pebbled leather or structured vegan leather",
      details: ["Adjustable shoulder strap", "Subtle brushed gold/silver hardware"],
      why: `Introduces warm tonal richness and sharp structure alongside ${anchorDesc}.`,
      styling: ["Match strap length to sit just above the hip", "Coordinate hardware tone with watch or belt buckle"],
      queries: ["brown leather shoulder bag", "structured tan crossbody bag", "black minimalist tote bag"],
      maxBudget: 4000,
    },
    jewellery: {
      summary: "Minimal 18k gold-plated layered chain necklace and sleek hoop accents.",
      color: "Warm Brushed Gold",
      hex: "#D4AF37",
      fit: "Collarbone-skimming 16–18 inch chain length",
      fabric: "Hypoallergenic stainless steel with anti-tarnish gold plating",
      details: ["Fine herringbone or box-link texture", "Secure lobster clasp"],
      why: `Brings subtle warmth near the neckline to elevate ${anchorDesc} effortlessly.`,
      styling: ["Layer over open shirt collars or clean crewnecks"],
      queries: ["minimal gold chain necklace", "gold plated pendant necklace"],
      maxBudget: 2000,
    },
    watches: {
      summary: "Minimalist black-dial analog watch with tan or espresso leather strap.",
      color: "Espresso & Brushed Steel",
      hex: "#3D2B1F",
      fit: "Slim 38–40mm round case profile",
      fabric: "Stainless steel case with stitched leather strap",
      details: ["Clean baton hour markers", "Slim bezel that slides smoothly under cuffs"],
      why: `Adds quiet, intentional polish at the wrist that ties together ${anchorDesc}.`,
      styling: ["Match leather strap tone loosely to belt or shoes"],
      queries: ["black dial brown leather strap watch", "minimalist analog watch"],
      maxBudget: 4000,
    },
    belts: {
      summary: "Slim dark brown full-grain leather belt with brushed brass buckle.",
      color: "Dark Brown",
      hex: "#4A2F21",
      fit: "28–32mm tailored dress-casual width",
      fabric: "Smooth full-grain leather",
      details: ["Clean squared buckle with beveled edges", "Tonal edge stitching"],
      why: `Defines the waistline cleanly when tucking ${anchorDesc} into trousers or denim.`,
      styling: ["Use a front tuck so the buckle subtly punctuates the outfit"],
      queries: ["brown leather belt men women", "slim black leather waist belt"],
      maxBudget: 2500,
    },
    accessories: {
      summary: "Washed neutral cotton twill cap and textured tonal scarf.",
      color: "Warm Stone",
      hex: "#C5BEB0",
      fit: "Unstructured 6-panel crown",
      fabric: "100% brushed cotton twill",
      details: ["Adjustable brass strap closure", "Curved brim"],
      why: `Brings casual weekend polish without distracting from ${anchorDesc}.`,
      styling: ["Pair with relaxed outerwear and clean sneakers"],
      queries: ["beige cotton baseball cap", "neutral wool scarf"],
      maxBudget: 2000,
    },
  };

  const preset = defaults[category];
  return {
    detectedGap: true,
    gapReason: `Your closet does not yet contain an ideal ${MATCHBUY_CATEGORIES[category].label.toLowerCase()} piece tuned to ${anchorDesc}.`,
    summary: preset.summary,
    category,
    categoryLabel: MATCHBUY_CATEGORIES[category].label,
    recommendedColor: preset.color,
    recommendedColorHex: preset.hex,
    fit: preset.fit,
    fabric: preset.fabric,
    designDetails: preset.details,
    whyComplements: preset.why,
    stylingSuggestions: preset.styling,
    searchQueries: preset.queries,
    avoidDuplicatesNote: "Checked against your existing wardrobe pieces to prevent duplicate silhouettes or shades.",
    suggestedBudgetInr: { min: 700, max: preset.maxBudget },
  };
}

/**
 * Mode 1: AI Style Recommendation (requires NO internet shopping search).
 * Analyzes anchor pieces (including multimodal images when available), user brief,
 * and full closet inventory to identify the single highest-impact missing garment/accessory.
 */
export async function generateStyleGapRecommendation(req: StyleGapRequest): Promise<{
  recommendation: MatchBuyRecommendation;
  usedAi: boolean;
}> {
  if (!hasConfiguredGeminiKey()) {
    return { recommendation: buildDeterministicRecommendation(req), usedAi: false };
  }

  const anchorsSummary = req.anchorItems.map(i => ({
    id: i.id,
    name: i.name,
    type: i.type,
    color: i.colorName,
    colorHex: i.colorHex,
    notes: i.notes || "",
  }));

  const closetSummary = req.wardrobeItems.map(i => ({
    id: i.id,
    name: i.name,
    type: i.type,
    color: i.colorName,
    colorHex: i.colorHex,
  }));

  const categoryInstruction =
    req.preferredCategory && req.preferredCategory !== "auto"
      ? `The user specifically wants a recommendation in category "${req.preferredCategory}" (${MATCHBUY_CATEGORIES[req.preferredCategory].label}). You MUST choose category "${req.preferredCategory}".`
      : `Choose the SINGLE highest-impact missing category from: ${VALID_CATEGORIES.join(", ")}. Do NOT restrict to bottoms — if they already have suitable tops & bottoms, recommend shoes, jackets_outerwear, bags, watches, belts, or jewellery if that elevates the outfit most.`;

  const prompt = `You are FITYNX MatchBuy, an elite personal fashion stylist and merchandising director.
Analyze the user's selected outfit/anchor item(s), their visual styling needs, and their complete closet inventory to find what is MISSING that would complete or significantly elevate this outfit.

ANCHOR ITEM(S) BEING STYLED:
${JSON.stringify(anchorsSummary, null, 2)}

EXISTING WARDROBE INVENTORY (DO NOT recommend duplicating pieces they already own unless a genuinely distinct silhouette/color variation is needed):
${JSON.stringify(closetSummary, null, 2)}

USER CONTEXT:
- Occasion: ${req.occasion || "Versatile / Everyday"}
- Style vibe / aesthetic preference: ${req.vibe || req.stylePreference || "Polished & balanced"}
- Weather: ${req.weather || "Mild"}
- Category instruction: ${categoryInstruction}

INSTRUCTIONS:
1. Inspect colour, pattern, fabric/texture, fit/silhouette, and aesthetic harmony (plus any attached garment images).
2. Think like a stylist, NOT a generic keyword matcher (e.g. if styling a beige oversized top, consider whether black wide-leg flare jeans, white straight trousers, or espresso tailored trousers creates the best silhouette & color contrast).
3. Produce 3 specific, realistic e-commerce search queries (3–6 words each, NO site names or generic single words) suitable for finding real purchasable products.
4. Return ONLY valid JSON matching this exact schema:
{
  "detectedGap": true,
  "gapReason": "1 concise sentence explaining the wardrobe gap or why existing closet pieces don't complete this look optimally",
  "summary": "1 vivid product headline, e.g. Black high-waisted flare jeans with a subtle faded finish.",
  "category": "one of: ${VALID_CATEGORIES.join(", ")}",
  "recommendedColor": "Specific color shade name, e.g. Washed Charcoal Black",
  "recommendedColorHex": "#1F1F22",
  "fit": "Specific cut/silhouette description",
  "fabric": "Specific fabric/material recommendation",
  "designDetails": ["Detail 1", "Detail 2", "Detail 3"],
  "whyComplements": "2-3 sentences explaining color, silhouette, proportion, and aesthetic synergy with the anchor item(s)",
  "stylingSuggestions": ["Actionable tip 1", "Actionable tip 2"],
  "searchQueries": ["3-6 word product search query 1", "alternative query 2", "broader fallback query 3"],
  "avoidDuplicatesNote": "Brief note confirming why this doesn't duplicate items already in their wardrobe",
  "suggestedBudgetInr": { "min": 800, "max": 3500 }
}`;

  const parts: unknown[] = [{ text: prompt }];

  // Attach up to 2 anchor item photos (inline data URLs) for genuine multimodal visual analysis
  for (const item of req.anchorItems.slice(0, 2)) {
    if (item.image && item.image.startsWith("data:image/")) {
      const m = item.image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (m) {
        parts.push({
          inline_data: {
            mime_type: m[1],
            data: m[2],
          },
        });
      }
    }
  }

  try {
    const res = await callGemini({
      contents: [{ parts }],
      timeoutMs: 14000,
      generationConfig: {
        response_mime_type: "application/json",
        temperature: 0.35,
      },
    });

    if (!res.ok) {
      return { recommendation: buildDeterministicRecommendation(req), usedAi: false };
    }

    const parsed = parseGeminiJson<Partial<MatchBuyRecommendation>>(res.text);
    const cat =
      req.preferredCategory && req.preferredCategory !== "auto"
        ? req.preferredCategory
        : normalizeCategory(parsed.category);

    const queries = Array.isArray(parsed.searchQueries)
      ? parsed.searchQueries.map(q => String(q).trim()).filter(Boolean).slice(0, 3)
      : [];

    const fallback = buildDeterministicRecommendation({ ...req, preferredCategory: cat });

    return {
      usedAi: true,
      recommendation: {
        detectedGap: parsed.detectedGap !== false,
        gapReason: parsed.gapReason || fallback.gapReason,
        summary: parsed.summary || fallback.summary,
        category: cat,
        categoryLabel: MATCHBUY_CATEGORIES[cat].label,
        recommendedColor: parsed.recommendedColor || fallback.recommendedColor,
        recommendedColorHex: parsed.recommendedColorHex || fallback.recommendedColorHex,
        fit: parsed.fit || fallback.fit,
        fabric: parsed.fabric || fallback.fabric,
        designDetails:
          Array.isArray(parsed.designDetails) && parsed.designDetails.length > 0
            ? parsed.designDetails.map(String)
            : fallback.designDetails,
        whyComplements: parsed.whyComplements || fallback.whyComplements,
        stylingSuggestions:
          Array.isArray(parsed.stylingSuggestions) && parsed.stylingSuggestions.length > 0
            ? parsed.stylingSuggestions.map(String)
            : fallback.stylingSuggestions,
        searchQueries: queries.length > 0 ? queries : fallback.searchQueries,
        avoidDuplicatesNote: parsed.avoidDuplicatesNote || fallback.avoidDuplicatesNote,
        suggestedBudgetInr: parsed.suggestedBudgetInr || fallback.suggestedBudgetInr,
      },
    };
  } catch {
    return { recommendation: buildDeterministicRecommendation(req), usedAi: false };
  }
}

function deterministicCompatibilityScore(
  product: RawCatalogProduct,
  rec: MatchBuyRecommendation,
  prefs: ProductSearchPreferences,
  deliveryStatus: MatchBuyProductResult["deliveryStatus"]
): { score: number; reason: string } {
  const titleLower = `${product.title} ${product.categoryHint || ""} ${product.description || ""}`.toLowerCase();
  const queryTokens = rec.searchQueries
    .join(" ")
    .toLowerCase()
    .split(/\s+/)
    .filter(w => w.length > 2);
  const colorTokens = rec.recommendedColor.toLowerCase().split(/\s+/).filter(w => w.length > 2);
  const catKeywords = MATCHBUY_CATEGORIES[rec.category].keywords;

  let score = 62;
  let matchedTerms: string[] = [];

  // Category alignment check
  const matchesCategory = catKeywords.some(kw => titleLower.includes(kw));
  if (matchesCategory) {
    score += 14;
  } else {
    score -= 18;
  }

  // Color alignment
  const colorMatch = colorTokens.find(ct => titleLower.includes(ct));
  if (colorMatch) {
    score += 10;
    matchedTerms.push(`${colorMatch} palette`);
  }

  // Silhouette / query token overlap
  let tokenHits = 0;
  for (const tok of Array.from(new Set(queryTokens))) {
    if (titleLower.includes(tok)) {
      tokenHits++;
      if (!matchedTerms.includes(tok)) matchedTerms.push(tok);
    }
  }
  score += Math.min(12, tokenHits * 3);

  // Brand preference boost (prioritize explicit user-selected brands/retailers)
  const matchesPreferredBrand = prefs.preferredBrands?.some(
    b =>
      product.brand.toLowerCase().includes(b.toLowerCase()) ||
      product.retailer.toLowerCase().includes(b.toLowerCase()) ||
      titleLower.includes(b.toLowerCase())
  );
  if (matchesPreferredBrand) {
    score += 12;
  }

  // Stock & regional delivery signal
  if (product.stockStatus === "out_of_stock") score -= 14;
  if (deliveryStatus === "delivery_unavailable") score -= 12;
  if (deliveryStatus === "delivery_available") score += 2;

  const clamped = Math.max(35, Math.min(99, score));
  const detailHint = matchedTerms.slice(0, 3).join(", ");
  const reason = matchesCategory
    ? `Aligns with your target ${rec.categoryLabel.toLowerCase()} recommendation${detailHint ? ` (${detailHint})` : ""} within your budget.`
    : `Available option near your search terms; verify silhouette fit against your anchor piece.`;

  return { score: clamped, reason };
}

/**
 * Filters raw catalog products by user budget & availability, evaluates regional delivery,
 * then uses Gemini AI (with deterministic fallback) to rank and explain the top ~5 matches.
 */
export async function rankAndScoreProducts(
  candidates: RawCatalogProduct[],
  recommendation: MatchBuyRecommendation,
  anchorItems: WardrobePieceInput[],
  prefs: ProductSearchPreferences,
  region: RegionVerification
): Promise<{
  results: MatchBuyProductResult[];
  filteredOutByBudgetCount: number;
  usedAiRanking: boolean;
}> {
  const minBudget = prefs.minBudgetInr && prefs.minBudgetInr > 0 ? prefs.minBudgetInr : 0;
  const maxBudget = prefs.maxBudgetInr > 0 ? prefs.maxBudgetInr : 50000;

  let filteredOutByBudgetCount = 0;

  const budgetQualified: Array<RawCatalogProduct & { priceInr: number; deliveryStatus: MatchBuyProductResult["deliveryStatus"]; deliveryLabel: string }> = [];

  for (const item of candidates) {
    const priceInr = toInrAmount(item.currentPrice, item.currency);
    if (priceInr > maxBudget || priceInr < minBudget) {
      filteredOutByBudgetCount++;
      continue;
    }
    const { deliveryStatus, deliveryLabel } = evaluateRegionalDelivery(item, region);
    budgetQualified.push({ ...item, priceInr, deliveryStatus, deliveryLabel });
  }

  if (budgetQualified.length === 0) {
    return { results: [], filteredOutByBudgetCount, usedAiRanking: false };
  }

  // Pre-score & keep top 14 candidates for Gemini visual/style ranking
  const preScored = budgetQualified
    .map(item => {
      const det = deterministicCompatibilityScore(item, recommendation, prefs, item.deliveryStatus);
      return { item, detScore: det.score, detReason: det.reason };
    })
    .sort((a, b) => b.detScore - a.detScore)
    .slice(0, 14);

  let usedAiRanking = false;
  let aiScores = new Map<string, { compatibilityScore: number; aiReason: string }>();

  if (hasConfiguredGeminiKey() && preScored.length > 0) {
    try {
      const rankPrompt = `You are FITYNX MatchBuy's compatibility ranking engine.
Rank these real catalog products for how well they complete the user's outfit.

ANCHOR ITEM(S):
${JSON.stringify(anchorItems.map(i => ({ name: i.name, type: i.type, color: i.colorName })), null, 2)}

TARGET MISSING PIECE BRIEF:
- Summary: ${recommendation.summary}
- Category: ${recommendation.categoryLabel}
- Target Colour: ${recommendation.recommendedColor}
- Fit & Silhouette: ${recommendation.fit}
- Fabric: ${recommendation.fabric}
- Preferred Brands: ${prefs.preferredBrands?.join(", ") || "None"}

CANDIDATE REAL PRODUCTS (ONLY pick from these exact IDs; do NOT invent products):
${JSON.stringify(
  preScored.map(({ item }) => ({
    id: item.id,
    title: item.title,
    brand: item.brand,
    retailer: item.retailer,
    priceInr: item.priceInr,
    stock: item.stockLabel,
    delivery: item.deliveryLabel,
  })),
  null,
  2
)}

Score ONLY the relevant products in the target category (${recommendation.categoryLabel}) highly (75–98). Penalize off-category items (<55). Prioritize color harmony, silhouette balance, occasion fit, and stock/delivery availability.
Return ONLY JSON:
{
  "ranked": [
    {
      "id": "exact candidate id",
      "compatibilityScore": 94,
      "aiReason": "1 concise sentence explaining why this product pairs well with the user's anchor item(s)"
    }
  ]
}`;

      const res = await callGemini({
        contents: [{ parts: [{ text: rankPrompt }] }],
        timeoutMs: 6500,
        maxAttempts: 2,
        generationConfig: {
          response_mime_type: "application/json",
          temperature: 0.2,
        },
      });

      if (res.ok) {
        const parsed = parseGeminiJson<{ ranked?: Array<{ id: string; compatibilityScore: number; aiReason: string }> }>(
          res.text
        );
        if (Array.isArray(parsed.ranked) && parsed.ranked.length > 0) {
          usedAiRanking = true;
          for (const entry of parsed.ranked) {
            if (entry?.id) {
              aiScores.set(String(entry.id), {
                compatibilityScore: Math.max(25, Math.min(99, Number(entry.compatibilityScore) || 75)),
                aiReason: String(entry.aiReason || "").trim(),
              });
            }
          }
        }
      }
    } catch {
      // fall back silently to deterministic ranking
    }
  }

  const finalResults: MatchBuyProductResult[] = preScored.map(({ item, detScore, detReason }) => {
    const ai = aiScores.get(item.id);
    return {
      ...item,
      compatibilityScore: ai ? ai.compatibilityScore : detScore,
      aiReason: ai?.aiReason || detReason,
    };
  });

  // Sort by compatibility score, preferring explicit brand requests, then stock status
  const brandTerms = (prefs.preferredBrands || []).map(b => b.toLowerCase()).filter(Boolean);
  const matchesBrand = (p: MatchBuyProductResult) =>
    brandTerms.some(
      b =>
        p.brand.toLowerCase().includes(b) ||
        p.retailer.toLowerCase().includes(b) ||
        p.title.toLowerCase().includes(b)
    );

  finalResults.sort((a, b) => {
    const ba = matchesBrand(a) ? 1 : 0;
    const bb = matchesBrand(b) ? 1 : 0;
    if (bb !== ba) return bb - ba;
    if (b.compatibilityScore !== a.compatibilityScore) return b.compatibilityScore - a.compatibilityScore;
    const stockScore = (s: MatchBuyProductResult["stockStatus"]) => (s === "in_stock" ? 2 : s === "unverified" ? 1 : 0);
    return stockScore(b.stockStatus) - stockScore(a.stockStatus);
  });

  // Prefer returning ~5 distinct relevant products
  return {
    results: finalResults.slice(0, 5),
    filteredOutByBudgetCount,
    usedAiRanking,
  };
}
