import { callGemini, hasConfiguredGeminiKey, parseGeminiJson } from "../../gemini.js";
import type {
  FitScoreAnalysis,
  FitScoreCategoryScores,
  FitScoreMissingPiece,
  FitScoreUpgradeItem,
  FitScoreWardrobeMatch,
} from "../../types.js";
import { MATCHBUY_CATEGORIES, type MatchBuyCategory } from "../matchbuy/types.js";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB decoded limit
const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
const VALID_CATEGORIES = Object.keys(MATCHBUY_CATEGORIES) as Array<Exclude<MatchBuyCategory, "auto">>;

export interface WardrobeSummaryInput {
  id: string;
  name: string;
  type: string;
  colorName: string;
  colorHex: string;
  notes?: string;
}

export interface ParsedImageData {
  mimeType: string;
  base64Data: string;
}

export function parseAndValidateImageDataUrl(image: unknown): ParsedImageData {
  if (!image || typeof image !== "string") {
    throw new Error("A valid outfit image is required.");
  }

  const trimmed = image.trim();
  const match = trimmed.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new Error("Unsupported image format. Please upload a JPG, PNG, or WEBP photo.");
  }

  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIME.has(mimeType)) {
    throw new Error(`Unsupported image type (${mimeType}). Please use JPG, PNG, or WEBP.`);
  }

  const base64Data = match[2].replace(/\s+/g, "");
  const approxBytes = Math.floor((base64Data.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw new Error("Image is too large (over 10 MB). Please upload a smaller photo.");
  }

  return { mimeType, base64Data };
}

function clampScore(val: unknown, fallback = 7.0): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(10, Math.max(1, num)) * 10) / 10;
}

function normalizeCategory(raw?: string): Exclude<MatchBuyCategory, "auto"> {
  if (!raw) return "accessories";
  const lower = raw.toLowerCase().trim();
  if ((VALID_CATEGORIES as string[]).includes(lower)) {
    return lower as Exclude<MatchBuyCategory, "auto">;
  }
  if (lower.includes("jean") || lower.includes("trouser") || lower.includes("pant") || lower.includes("denim")) {
    return "jeans_trousers";
  }
  if (lower.includes("short") || lower.includes("skirt") || lower.includes("bottom")) return "bottoms";
  if (lower.includes("shoe") || lower.includes("sneaker") || lower.includes("boot") || lower.includes("loafer") || lower.includes("footwear")) {
    return "shoes";
  }
  if (lower.includes("jacket") || lower.includes("coat") || lower.includes("blazer") || lower.includes("outer")) {
    return "jackets_outerwear";
  }
  if (lower.includes("bag") || lower.includes("tote") || lower.includes("sling")) return "bags";
  if (lower.includes("jewel") || lower.includes("neck") || lower.includes("ring") || lower.includes("earring")) return "jewellery";
  if (lower.includes("watch")) return "watches";
  if (lower.includes("belt")) return "belts";
  if (lower.includes("top") || lower.includes("shirt") || lower.includes("tee") || lower.includes("knit")) return "tops";
  return "accessories";
}

function sanitizeCategoryScores(raw: any): FitScoreCategoryScores {
  const pick = (k: keyof FitScoreCategoryScores, fallbackReason: string) => ({
    score: clampScore(raw?.[k]?.score, 7.0),
    reason: typeof raw?.[k]?.reason === "string" && raw[k].reason.trim()
      ? raw[k].reason.trim()
      : fallbackReason,
  });

  return {
    colourCoordination: pick("colourCoordination", "Colour harmony evaluated from visible outfit palette."),
    topBottomCompatibility: pick("topBottomCompatibility", "Assessed balance between upper and lower garments."),
    clothingProportions: pick("clothingProportions", "Evaluated silhouette balance and visual line placement."),
    overallAesthetic: pick("overallAesthetic", "Considered cohesiveness of style direction."),
    footwearCompatibility: pick("footwearCompatibility", "Checked footwear alignment with visible outfit proportions."),
    accessories: pick("accessories", "Evaluated supporting details and finishing accents."),
    occasionSuitability: pick("occasionSuitability", "Measured formality against your stated occasion."),
    layeringAndStyling: pick("layeringAndStyling", "Evaluated styling cues such as hems, cuffs, tucking, and layers."),
    overallCoherence: pick("overallCoherence", "Overall harmony across all visible elements."),
  };
}

function sanitizeUpgrades(raw: unknown): FitScoreUpgradeItem[] {
  if (!Array.isArray(raw)) return [];
  const validAreas = new Set(["top", "bottom", "footwear", "outerwear", "accessories", "colour", "layering", "silhouette"]);
  const validPriorities = new Set(["high", "medium", "polish"]);

  return raw
    .filter(item => item && typeof item === "object")
    .slice(0, 6)
    .map((item: any, idx: number) => ({
      id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `upg_${Date.now()}_${idx}`,
      title: String(item.title || "Styling refinement").trim(),
      area: (validAreas.has(String(item.area)) ? String(item.area) : "silhouette") as FitScoreUpgradeItem["area"],
      suggestion: String(item.suggestion || "").trim(),
      whyItImproves: String(item.whyItImproves || "").trim(),
      priority: (validPriorities.has(String(item.priority)) ? String(item.priority) : "medium") as FitScoreUpgradeItem["priority"],
    }))
    .filter(u => u.suggestion.length > 0 && u.whyItImproves.length > 0);
}

function sanitizeWardrobeMatches(
  raw: unknown,
  wardrobeMap: Map<string, WardrobeSummaryInput>
): FitScoreWardrobeMatch[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const verified: FitScoreWardrobeMatch[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const id = String((item as any).wardrobeItemId || "").trim();
    const owned = wardrobeMap.get(id);
    // Strict anti-hallucination guard: only allow items that genuinely exist in the user's wardrobe
    if (!owned || seen.has(id)) continue;
    seen.add(id);

    verified.push({
      wardrobeItemId: owned.id,
      itemName: owned.name,
      replacesOrAdds: String((item as any).replacesOrAdds || "Swap / layer option").trim(),
      whyItWorks: String((item as any).whyItWorks || `Your ${owned.colorName} ${owned.name} balances the outfit nicely.`).trim(),
      stylingTip: String((item as any).stylingTip || "Pair together for a clean, cohesive look.").trim(),
    });
  }

  return verified.slice(0, 5);
}

function sanitizeMissingPieces(raw: unknown): FitScoreMissingPiece[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(item => item && typeof item === "object")
    .slice(0, 4)
    .map((item: any, idx: number) => {
      const cat = normalizeCategory(item.category);
      const queries = Array.isArray(item.searchQueries)
        ? item.searchQueries.map((q: unknown) => String(q).trim()).filter(Boolean).slice(0, 3)
        : [];
      const fallbackQuery = `${item.recommendedColor || ""} ${item.title || MATCHBUY_CATEGORIES[cat].keywords[0]}`.trim();

      return {
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `miss_${Date.now()}_${idx}`,
        title: String(item.title || MATCHBUY_CATEGORIES[cat].label).trim(),
        category: cat,
        recommendedColor: String(item.recommendedColor || "Neutral").trim(),
        colorHex: /^#[0-9A-Fa-f]{6}$/.test(String(item.colorHex || "")) ? String(item.colorHex) : "#222222",
        fit: String(item.fit || "Relaxed balanced fit").trim(),
        whyItMatches: String(item.whyItMatches || "Complements your visible colour palette and proportions.").trim(),
        howItImproves: String(item.howItImproves || "Adds cohesion and finishes the silhouette cleanly.").trim(),
        searchQueries: queries.length > 0 ? queries : [fallbackQuery],
        estimatedBudgetInr: Math.max(500, Math.min(25000, Number(item.estimatedBudgetInr) || 2500)),
      };
    });
}

function formatWardrobeForPrompt(items: WardrobeSummaryInput[]): string {
  if (items.length === 0) {
    return "USER WARDROBE IS CURRENTLY EMPTY (0 owned items). You MUST return wardrobeMatches: [].";
  }
  const compact = items.slice(0, 80).map(i => ({
    id: i.id,
    name: i.name,
    type: i.type,
    color: i.colorName,
    colorHex: i.colorHex,
    notes: i.notes || "",
  }));
  return `USER'S ACTUAL OWNED WARDROBE (use ONLY these exact "id" values for wardrobeMatches — NEVER invent an ID):\n${JSON.stringify(compact, null, 2)}`;
}

export async function analyzeOutfitPhoto(params: {
  image: string;
  occasion?: string;
  stylePreference?: string;
  wardrobeItems: WardrobeSummaryInput[];
}): Promise<FitScoreAnalysis> {
  if (!hasConfiguredGeminiKey()) {
    const err = new Error("AI stylist service is not configured on the server (missing GEMINI_API_KEY).");
    (err as any).statusCode = 503;
    throw err;
  }

  const parsedImg = parseAndValidateImageDataUrl(params.image);
  const occasion = (params.occasion || "Everyday / Smart Casual").trim();
  const stylePreference = (params.stylePreference || "Open / Balanced Editorial").trim();
  const wardrobeMap = new Map(params.wardrobeItems.map(i => [i.id, i]));

  const prompt = `You are FitScore AI inside FITYNX — a warm, observant, honest, world-class personal fashion stylist and editorial critic.

The user uploaded a photograph of themselves wearing an outfit for evaluation.
Requested context:
- Occasion: ${occasion}
- Chosen Style Vibe / Preference: ${stylePreference}

${formatWardrobeForPrompt(params.wardrobeItems)}

STYLING & HONESTY RULES (MANDATORY):
1. Be constructive, specific, and supportive. NEVER judge or comment negatively on the person's body, face, skin, weight, or physical appearance. Focus strictly on clothing, proportions, colour harmony, layering, footwear, and styling details.
2. NEVER pretend to know details that cannot reliably be seen in a photograph — specifically fabric quality/thread count, exact garment sizing/measurements, or items cropped out of frame (for instance, if shoes or accessories are out of shot, state that clearly in "uncertaintyNotes" and score honestly without inventing unseen shoes).
3. Clearly distinguish subjective style choices from practical styling issues in "subjectiveNote" — remind the user gently that style ratings reflect coherence and your chosen vibe rather than objective rules.
4. MY WARDROBE FIRST: Before suggesting any shopping ("missingPieces"), inspect the USER'S ACTUAL OWNED WARDROBE above.
   - If the user already owns a piece that would genuinely upgrade or complete this look, include it in "wardrobeMatches" using its EXACT "id" from the list above, explain WHY it works, and do NOT invent items they don't own.
   - For gaps where nothing in their wardrobe fits well, suggest concise missing pieces in "missingPieces" tailored for real online retail search (prefer affordable, practical everyday options).
5. Give SPECIFIC, concrete styling advice (e.g. half-tucking, cuffing sleeves, switching stark white sneakers to warm ecru suede loafers) — no generic filler like "add confidence".
6. Evaluate all 9 categories individually from 1.0 to 10.0, and compute a realistic overallScore out of 10.0 (1 decimal place). Do not hand out 9.5+ by default; be fairly calibrated.

Return ONLY valid JSON matching this exact schema:
{
  "overallScore": 7.8,
  "headline": "Short 4-8 word editorial verdict headline",
  "detectedPieces": ["Visible piece 1 (color + garment)", "Visible piece 2"],
  "summaryExplanation": "2-3 sentence honest explanation of the overall score and how the look reads as a whole.",
  "subjectiveNote": "1 concise sentence clarifying what is subjective preference vs practical styling balance.",
  "uncertaintyNotes": ["Any visual limitation, e.g. Footwear is cropped out of frame; exact fabric weight and sizing cannot be confirmed from a single photo."],
  "categories": {
    "colourCoordination": { "score": 8.2, "reason": "1 specific sentence." },
    "topBottomCompatibility": { "score": 7.9, "reason": "1 specific sentence." },
    "clothingProportions": { "score": 7.5, "reason": "1 specific sentence." },
    "overallAesthetic": { "score": 8.0, "reason": "1 specific sentence." },
    "footwearCompatibility": { "score": 7.0, "reason": "1 specific sentence (mention if not visible)." },
    "accessories": { "score": 6.5, "reason": "1 specific sentence." },
    "occasionSuitability": { "score": 8.4, "reason": "1 specific sentence." },
    "layeringAndStyling": { "score": 7.2, "reason": "1 specific sentence." },
    "overallCoherence": { "score": 7.8, "reason": "1 specific sentence." }
  },
  "strengths": ["Specific strength 1", "Specific strength 2", "Specific strength 3"],
  "weaknesses": ["Constructive improvement opportunity 1", "Constructive improvement opportunity 2"],
  "upgrades": [
    {
      "id": "u1",
      "title": "Actionable upgrade headline",
      "area": "bottom",
      "suggestion": "What to change or adjust",
      "whyItImproves": "Why this specifically elevates proportion, colour, or cohesion",
      "priority": "high"
    }
  ],
  "wardrobeMatches": [
    {
      "wardrobeItemId": "EXACT_ID_FROM_OWNED_WARDROBE",
      "itemName": "Exact item name",
      "replacesOrAdds": "Replaces current bottom / Adds outer layer / Finishing accent",
      "whyItWorks": "Why this owned item elevates the uploaded outfit",
      "stylingTip": "How to wear them together"
    }
  ],
  "missingPieces": [
    {
      "id": "m1",
      "title": "Specific missing garment/accessory title",
      "category": "jeans_trousers",
      "recommendedColor": "Warm Ecru",
      "colorHex": "#EFECE3",
      "fit": "High-waisted straight cut",
      "whyItMatches": "Why this matches the visible pieces",
      "howItImproves": "How it lifts the overall FitScore",
      "searchQueries": ["ecru straight fit trousers", "cream relaxed chinos"],
      "estimatedBudgetInr": 2500
    }
  ]
}`;

  const result = await callGemini({
    timeoutMs: 25000,
    maxAttempts: 6,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: parsedImg.mimeType,
              data: parsedImg.base64Data,
            },
          },
        ],
      },
    ],
    generationConfig: {
      response_mime_type: "application/json",
      temperature: 0.3,
    },
  });

  if (!result.ok) {
    const err = new Error(result.error || "Gemini failed to analyze the outfit photo.");
    (err as any).statusCode = result.status || 502;
    throw err;
  }

  const parsed = parseGeminiJson<any>(result.text);

  const detectedPieces = Array.isArray(parsed.detectedPieces)
    ? parsed.detectedPieces.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 10)
    : [];

  const uncertaintyNotes = Array.isArray(parsed.uncertaintyNotes)
    ? parsed.uncertaintyNotes.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 5)
    : ["Fabric texture, exact sizing, and details outside the photo frame cannot be reliably confirmed."];

  return {
    id: `fit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    overallScore: clampScore(parsed.overallScore, 7.5),
    headline: String(parsed.headline || "Balanced look with room to sharpen").trim(),
    detectedPieces,
    summaryExplanation: String(
      parsed.summaryExplanation || "Evaluated across colour harmony, silhouette balance, and occasion alignment."
    ).trim(),
    subjectiveNote: String(
      parsed.subjectiveNote || "FitScore reflects styling harmony principles rather than objective fashion rules."
    ).trim(),
    uncertaintyNotes,
    categories: sanitizeCategoryScores(parsed.categories),
    strengths: Array.isArray(parsed.strengths)
      ? parsed.strengths.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 6)
      : [],
    weaknesses: Array.isArray(parsed.weaknesses)
      ? parsed.weaknesses.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 6)
      : [],
    upgrades: sanitizeUpgrades(parsed.upgrades),
    wardrobeMatches: sanitizeWardrobeMatches(parsed.wardrobeMatches, wardrobeMap),
    missingPieces: sanitizeMissingPieces(parsed.missingPieces),
    occasion,
    stylePreference,
    createdAt: Date.now(),
    usedAi: true,
  };
}

export async function regenerateFitUpgrades(params: {
  image?: string;
  detectedPieces: string[];
  weaknesses: string[];
  previousUpgrades: string[];
  occasion: string;
  stylePreference: string;
  wardrobeItems: WardrobeSummaryInput[];
}): Promise<{ upgrades: FitScoreUpgradeItem[]; wardrobeMatches: FitScoreWardrobeMatch[] }> {
  if (!hasConfiguredGeminiKey()) {
    const err = new Error("AI stylist service is not configured on the server (missing GEMINI_API_KEY).");
    (err as any).statusCode = 503;
    throw err;
  }

  const wardrobeMap = new Map(params.wardrobeItems.map(i => [i.id, i]));
  const parts: any[] = [];

  const prompt = `You are FitScore AI inside FITYNX.
Generate a FRESH set of 4–5 actionable styling upgrades ("Upgrade My Fit") and check the user's actual wardrobe for alternatives they already own.

Outfit Context:
- Detected pieces: ${params.detectedPieces.join(", ") || "See attached photo"}
- Occasion: ${params.occasion}
- Style Preference: ${params.stylePreference}
- Key areas to elevate: ${params.weaknesses.join("; ") || "Proportions, colour contrast, and finishing details"}
- DO NOT repeat these earlier suggestions: ${params.previousUpgrades.join("; ") || "None"}

${formatWardrobeForPrompt(params.wardrobeItems)}

Return ONLY valid JSON:
{
  "upgrades": [
    {
      "id": "u_alt_1",
      "title": "Fresh specific styling direction",
      "area": "footwear",
      "suggestion": "Exact practical change or styling technique",
      "whyItImproves": "Clear explanation of why it elevates the outfit",
      "priority": "high"
    }
  ],
  "wardrobeMatches": [
    {
      "wardrobeItemId": "EXACT_ID_FROM_WARDROBE",
      "itemName": "Item name",
      "replacesOrAdds": "Role in outfit",
      "whyItWorks": "Why it improves the outfit",
      "stylingTip": "How to wear it"
    }
  ]
}`;

  parts.push({ text: prompt });

  if (params.image && params.image.startsWith("data:image/")) {
    try {
      const parsedImg = parseAndValidateImageDataUrl(params.image);
      parts.push({ inline_data: { mime_type: parsedImg.mimeType, data: parsedImg.base64Data } });
    } catch {
      // proceed with text context if image invalid
    }
  }

  const result = await callGemini({
    timeoutMs: 18000,
    maxAttempts: 5,
    contents: [{ parts }],
    generationConfig: {
      response_mime_type: "application/json",
      temperature: 0.65,
    },
  });

  if (!result.ok) {
    const err = new Error(result.error || "Failed to regenerate upgrade suggestions.");
    (err as any).statusCode = result.status || 502;
    throw err;
  }

  const parsed = parseGeminiJson<any>(result.text);
  return {
    upgrades: sanitizeUpgrades(parsed.upgrades),
    wardrobeMatches: sanitizeWardrobeMatches(parsed.wardrobeMatches, wardrobeMap),
  };
}

export async function answerFitFollowUp(params: {
  action: "why_score" | "another_alternative" | "use_wardrobe" | "improve_further" | "try_combo" | "custom";
  question?: string;
  analysis: FitScoreAnalysis;
  selectedWardrobeItem?: WardrobeSummaryInput;
  wardrobeItems: WardrobeSummaryInput[];
}): Promise<{ reply: string; suggestedWardrobeItemIds: string[] }> {
  if (!hasConfiguredGeminiKey()) {
    const err = new Error("AI stylist service is not configured on the server (missing GEMINI_API_KEY).");
    (err as any).statusCode = 503;
    throw err;
  }

  const wardrobeMap = new Map(params.wardrobeItems.map(i => [i.id, i]));

  const actionInstructions: Record<typeof params.action, string> = {
    why_score: "Explain clearly and constructively why the outfit earned this FitScore, referencing the strongest and lowest-scoring categories and what would raise it by 1+ point.",
    another_alternative: "Suggest a distinct alternative direction (different colour mood or silhouette twist) prioritized from their owned wardrobe first, or realistic styling alternatives.",
    use_wardrobe: "Look exclusively through the user's owned wardrobe inventory and craft the strongest possible upgrade combination using ONLY items they already own.",
    improve_further: "Give 3 high-impact styling polish tips (proportions, tucking, cuffing, layering, finishing detail) that require zero shopping to push this outfit toward a 9+.",
    try_combo: params.selectedWardrobeItem
      ? `The user clicked "Try this combination" using their owned item "${params.selectedWardrobeItem.name}" (${params.selectedWardrobeItem.colorName} ${params.selectedWardrobeItem.type}, id: ${params.selectedWardrobeItem.id}). Critique this new combination honestly: explain how it shifts the colour balance, proportions, and estimated score uplift, plus 2 exact styling tips.`
      : "Evaluate a refreshed combination using their best wardrobe alternative.",
    custom: params.question || "Answer the user's styling question thoughtfully using their outfit analysis and wardrobe.",
  };

  const compactAnalysis = {
    overallScore: params.analysis.overallScore,
    headline: params.analysis.headline,
    detectedPieces: params.analysis.detectedPieces,
    occasion: params.analysis.occasion,
    stylePreference: params.analysis.stylePreference,
    categories: params.analysis.categories,
    strengths: params.analysis.strengths,
    weaknesses: params.analysis.weaknesses,
  };

  const prompt = `You are FitScore AI inside FITYNX — an encouraging, deeply knowledgeable personal stylist.

CURRENT OUTFIT ANALYSIS:
${JSON.stringify(compactAnalysis, null, 2)}

${formatWardrobeForPrompt(params.wardrobeItems)}

TASK:
${actionInstructions[params.action]}
${params.question && params.action !== "custom" ? `User note: ${params.question}` : ""}

Rules:
- Be specific, warm, constructive, and practical (3–6 short sentences or crisp bullets).
- Never judge the user's body or invent wardrobe items they don't own.
- Return ONLY valid JSON:
{
  "reply": "Your clear, tailored stylist response",
  "suggestedWardrobeItemIds": ["ONLY exact IDs from the user wardrobe if referenced"]
}`;

  const result = await callGemini({
    timeoutMs: 15000,
    maxAttempts: 5,
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      response_mime_type: "application/json",
      temperature: 0.45,
    },
  });

  if (!result.ok) {
    const err = new Error(result.error || "Failed to generate stylist reply.");
    (err as any).statusCode = result.status || 502;
    throw err;
  }

  const parsed = parseGeminiJson<any>(result.text);
  const ids = Array.isArray(parsed.suggestedWardrobeItemIds)
    ? parsed.suggestedWardrobeItemIds
        .map((id: unknown) => String(id).trim())
        .filter((id: string) => wardrobeMap.has(id))
    : [];

  return {
    reply: String(parsed.reply || "Here is how you can refine the proportions and colour balance.").trim(),
    suggestedWardrobeItemIds: Array.from(new Set(ids)),
  };
}

export interface FitBattleOutfitEntry {
  label: string;
  overallScore: number;
  colourScore: number;
  proportionScore: number;
  accessoryScore: number;
  occasionScore: number;
  aestheticTag: string;
  standoutStrength: string;
  quickTweak: string;
}

export interface FitBattleResult {
  outfits: FitBattleOutfitEntry[];
  categoryWinners: {
    bestOverall: string;
    bestColourCoordination: string;
    bestProportions: string;
    bestAccessories: string;
    bestOccasionSuitability: string;
  };
  outcome: "winner" | "tie";
  winnerLabel: string | null;
  verdictHeadline: string;
  detailedComparison: string;
  tieNote?: string;
  usedAi: boolean;
}

export async function runFitBattle(params: {
  images: Array<{ label?: string; image: string }>;
  occasion?: string;
  stylePreference?: string;
}): Promise<FitBattleResult> {
  if (!hasConfiguredGeminiKey()) {
    const err = new Error("AI stylist service is not configured on the server (missing GEMINI_API_KEY).");
    (err as any).statusCode = 503;
    throw err;
  }

  if (!Array.isArray(params.images) || params.images.length < 2 || params.images.length > 4) {
    throw new Error("Fit Battle requires between 2 and 4 outfit photographs.");
  }

  const occasion = (params.occasion || "Everyday / Smart Casual").trim();
  const stylePreference = (params.stylePreference || "Open / Balanced").trim();
  const labels = params.images.map((item, idx) => item.label?.trim() || `Outfit ${String.fromCharCode(65 + idx)}`);

  const parts: any[] = [];
  const prompt = `You are FitScore AI judging a friendly, constructive "Fit Battle" between ${params.images.length} outfit options (${labels.join(", ")}).

Context:
- Occasion: ${occasion}
- Preferred Style Vibe: ${stylePreference}

STRICT RULES:
1. Evaluate clothing only — proportions, colour coordination, layering, accessories, footwear (note if unseen), and occasion fit. NEVER judge bodies or faces.
2. Score each outfit realistically out of 10.0 (overallScore, colourScore, proportionScore, accessoryScore, occasionScore).
3. CRITICAL TIE RULE: Do NOT artificially crown a winner if the outfits are genuinely close (e.g. overall scores within ~0.3–0.4 points) or if each outfit is equally strong for different valid moods/reasons. In that case set "outcome": "tie", "winnerLabel": null, and explain why each wins for different occasions/moods in "tieNote" and "detailedComparison".
4. If one outfit is clearly stronger for the stated occasion and proportions, set "outcome": "winner" and "winnerLabel" to that outfit's exact label (${labels.join(" | ")}).

Return ONLY valid JSON matching this schema:
{
  "outfits": [
    {
      "label": "${labels[0]}",
      "overallScore": 8.1,
      "colourScore": 8.4,
      "proportionScore": 7.9,
      "accessoryScore": 7.2,
      "occasionScore": 8.5,
      "aestheticTag": "2-4 word vibe label",
      "standoutStrength": "What this outfit does best",
      "quickTweak": "One realistic improvement"
    }
  ],
  "categoryWinners": {
    "bestOverall": "Outfit label or Tied",
    "bestColourCoordination": "Outfit label or Tied",
    "bestProportions": "Outfit label or Tied",
    "bestAccessories": "Outfit label or Tied",
    "bestOccasionSuitability": "Outfit label or Tied"
  },
  "outcome": "winner",
  "winnerLabel": "${labels[0]}",
  "verdictHeadline": "Crisp 5-9 word verdict",
  "detailedComparison": "3-4 sentence side-by-side editorial explanation comparing their trade-offs, proportions, colour mood, and occasion suitability.",
  "tieNote": "Only if outcome is tie: explain why choosing between them depends on mood/intent"
}`;

  parts.push({ text: prompt });

  params.images.forEach((entry, idx) => {
    const parsedImg = parseAndValidateImageDataUrl(entry.image);
    parts.push({ text: `\n--- ${labels[idx]} ---` });
    parts.push({
      inline_data: {
        mime_type: parsedImg.mimeType,
        data: parsedImg.base64Data,
      },
    });
  });

  const result = await callGemini({
    timeoutMs: 28000,
    maxAttempts: 6,
    contents: [{ parts }],
    generationConfig: {
      response_mime_type: "application/json",
      temperature: 0.3,
    },
  });

  if (!result.ok) {
    const err = new Error(result.error || "Failed to compare outfits with Gemini.");
    (err as any).statusCode = result.status || 502;
    throw err;
  }

  const parsed = parseGeminiJson<any>(result.text);

  const outfits: FitBattleOutfitEntry[] = labels.map((lbl, idx) => {
    const matched =
      (Array.isArray(parsed.outfits)
        ? parsed.outfits.find((o: any) => String(o?.label || "").toLowerCase() === lbl.toLowerCase()) ||
          parsed.outfits[idx]
        : null) || {};
    return {
      label: lbl,
      overallScore: clampScore(matched.overallScore, 7.5),
      colourScore: clampScore(matched.colourScore, 7.5),
      proportionScore: clampScore(matched.proportionScore, 7.5),
      accessoryScore: clampScore(matched.accessoryScore, 7.0),
      occasionScore: clampScore(matched.occasionScore, 7.5),
      aestheticTag: String(matched.aestheticTag || "Balanced look").trim(),
      standoutStrength: String(matched.standoutStrength || "Clean visual balance.").trim(),
      quickTweak: String(matched.quickTweak || "Refine finishing details.").trim(),
    };
  });

  const sorted = [...outfits].sort((a, b) => b.overallScore - a.overallScore);
  const spread = sorted.length >= 2 ? sorted[0].overallScore - sorted[1].overallScore : 1;
  const rawOutcome = parsed.outcome === "tie" || spread <= 0.3 ? "tie" : "winner";
  const winnerLabel =
    rawOutcome === "tie"
      ? null
      : labels.find(l => l.toLowerCase() === String(parsed.winnerLabel || "").toLowerCase()) || sorted[0].label;

  return {
    outfits,
    categoryWinners: {
      bestOverall: rawOutcome === "tie" ? "Tied (Equally Strong)" : String(parsed.categoryWinners?.bestOverall || winnerLabel),
      bestColourCoordination: String(parsed.categoryWinners?.bestColourCoordination || sorted[0].label),
      bestProportions: String(parsed.categoryWinners?.bestProportions || sorted[0].label),
      bestAccessories: String(parsed.categoryWinners?.bestAccessories || sorted[0].label),
      bestOccasionSuitability: String(parsed.categoryWinners?.bestOccasionSuitability || sorted[0].label),
    },
    outcome: rawOutcome,
    winnerLabel,
    verdictHeadline: String(
      parsed.verdictHeadline || (rawOutcome === "tie" ? "Too close to call — strong for different moods" : `${winnerLabel} takes the edge`)
    ).trim(),
    detailedComparison: String(
      parsed.detailedComparison || "Both outfits bring distinct strengths across colour balance, silhouette, and occasion alignment."
    ).trim(),
    tieNote: rawOutcome === "tie" ? String(parsed.tieNote || "The score gap is negligible — pick based on the mood you want to project.").trim() : undefined,
    usedAi: true,
  };
}

export interface FitRescoreComparison {
  previousScore: number;
  newScore: number;
  scoreDelta: number;
  whatImproved: string[];
  stillToPolish: string[];
  comparisonHeadline: string;
  comparisonSummary: string;
  newAnalysis: FitScoreAnalysis;
}

export async function rescoreOutfitPhoto(params: {
  newImage: string;
  previousAnalysis: FitScoreAnalysis;
  wardrobeItems: WardrobeSummaryInput[];
}): Promise<FitRescoreComparison> {
  if (!hasConfiguredGeminiKey()) {
    const err = new Error("AI stylist service is not configured on the server (missing GEMINI_API_KEY).");
    (err as any).statusCode = 503;
    throw err;
  }

  // Run full fresh analysis on the adjusted outfit first, then compare constructively
  const freshAnalysis = await analyzeOutfitPhoto({
    image: params.newImage,
    occasion: params.previousAnalysis.occasion,
    stylePreference: params.previousAnalysis.stylePreference,
    wardrobeItems: params.wardrobeItems,
  });

  const deltaPrompt = `You are FitScore AI comparing a user's BEFORE and AFTER outfit adjustment.

BEFORE ANALYSIS:
- Score: ${params.previousAnalysis.overallScore}/10
- Headline: ${params.previousAnalysis.headline}
- Detected pieces: ${params.previousAnalysis.detectedPieces.join(", ")}
- Earlier weaknesses: ${params.previousAnalysis.weaknesses.join("; ")}
- Suggested upgrades: ${params.previousAnalysis.upgrades.map(u => u.title).join("; ")}

AFTER ANALYSIS:
- Score: ${freshAnalysis.overallScore}/10
- Headline: ${freshAnalysis.headline}
- Detected pieces: ${freshAnalysis.detectedPieces.join(", ")}
- Strengths: ${freshAnalysis.strengths.join("; ")}
- Remaining opportunities: ${freshAnalysis.weaknesses.join("; ")}

Be encouraging, honest, and grounded ONLY in what changed between the two outfit analyses. Never criticize body/face.
Return ONLY valid JSON:
{
  "comparisonHeadline": "Crisp 4-8 word before-vs-after headline",
  "comparisonSummary": "2-3 sentence encouraging explanation of how the adjustment shifted the overall look.",
  "whatImproved": ["Specific improvement 1", "Specific improvement 2"],
  "stillToPolish": ["Optional next tweak 1"]
}`;

  let comparisonHeadline = "Adjusted look evaluated";
  let comparisonSummary = freshAnalysis.summaryExplanation;
  let whatImproved: string[] = freshAnalysis.strengths.slice(0, 3);
  let stillToPolish: string[] = freshAnalysis.weaknesses.slice(0, 2);

  try {
    const cmpRes = await callGemini({
      timeoutMs: 12000,
      maxAttempts: 4,
      contents: [{ parts: [{ text: deltaPrompt }] }],
      generationConfig: { response_mime_type: "application/json", temperature: 0.3 },
    });
    if (cmpRes.ok) {
      const parsed = parseGeminiJson<any>(cmpRes.text);
      if (parsed.comparisonHeadline) comparisonHeadline = String(parsed.comparisonHeadline).trim();
      if (parsed.comparisonSummary) comparisonSummary = String(parsed.comparisonSummary).trim();
      if (Array.isArray(parsed.whatImproved) && parsed.whatImproved.length > 0) {
        whatImproved = parsed.whatImproved.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 4);
      }
      if (Array.isArray(parsed.stillToPolish)) {
        stillToPolish = parsed.stillToPolish.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 3);
      }
    }
  } catch {
    // keep fresh analysis summary as graceful fallback
  }

  const scoreDelta = Math.round((freshAnalysis.overallScore - params.previousAnalysis.overallScore) * 10) / 10;

  return {
    previousScore: params.previousAnalysis.overallScore,
    newScore: freshAnalysis.overallScore,
    scoreDelta,
    whatImproved,
    stillToPolish,
    comparisonHeadline,
    comparisonSummary,
    newAnalysis: freshAnalysis,
  };
}
