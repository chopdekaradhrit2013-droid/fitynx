export type Group = "top" | "bottom" | "outerwear" | "dress" | "shoes" | "accessory";

export type GarmentType =
  | "tee" | "shirt" | "knit" | "hoodie"
  | "trousers" | "jeans" | "shorts" | "skirt"
  | "jacket" | "leather_jacket" | "coat" | "blazer"
  | "dress"
  | "sneakers" | "boots" | "loafers"
  | "bag" | "scarf" | "cap";

export interface GarmentTypeInfo { label: string; group: Group; formality: number; warmth: number }

/** formality: 0 casual → 4 formal · warmth: 0 light → 4 heavy */
export const GARMENT_TYPES: Record<GarmentType, GarmentTypeInfo> = {
  tee: { label: "T-shirt", group: "top", formality: 0, warmth: 0 },
  shirt: { label: "Shirt", group: "top", formality: 2, warmth: 1 },
  knit: { label: "Knit / sweater", group: "top", formality: 2, warmth: 3 },
  hoodie: { label: "Hoodie", group: "top", formality: 0, warmth: 3 },
  trousers: { label: "Trousers", group: "bottom", formality: 3, warmth: 2 },
  jeans: { label: "Jeans", group: "bottom", formality: 1, warmth: 2 },
  shorts: { label: "Shorts", group: "bottom", formality: 0, warmth: 0 },
  skirt: { label: "Skirt", group: "bottom", formality: 2, warmth: 1 },
  jacket: { label: "Jacket", group: "outerwear", formality: 1, warmth: 2 },
  leather_jacket: { label: "Leather Jacket", group: "outerwear", formality: 2, warmth: 3 },
  coat: { label: "Coat", group: "outerwear", formality: 3, warmth: 4 },
  blazer: { label: "Blazer", group: "outerwear", formality: 4, warmth: 2 },
  dress: { label: "Dress", group: "dress", formality: 3, warmth: 1 },
  sneakers: { label: "Sneakers", group: "shoes", formality: 0, warmth: 1 },
  boots: { label: "Boots", group: "shoes", formality: 2, warmth: 3 },
  loafers: { label: "Loafers / dress shoes", group: "shoes", formality: 4, warmth: 1 },
  bag: { label: "Bag", group: "accessory", formality: 2, warmth: 0 },
  scarf: { label: "Scarf", group: "accessory", formality: 2, warmth: 3 },
  cap: { label: "Cap / hat", group: "accessory", formality: 0, warmth: 1 },
};

export const GROUP_LABELS: Record<Group, string> = {
  top: "Tops", bottom: "Bottoms", outerwear: "Jackets & Outerwear", dress: "Dresses", shoes: "Shoes", accessory: "Accessories",
};

export interface WardrobeItem {
  id: string;
  name: string;
  type: GarmentType;
  colorName: string;
  colorHex: string;
  notes: string;
  /** Resized original photo (data URL). */
  image: string;
  /** Background-removed PNG (data URL) when automatic cut-out succeeded. */
  cutout?: string;
  sample?: boolean;
  price?: number;
  wearCount?: number;
  lastWorn?: number;
  createdAt: number;
}

export interface LookItem { itemId: string; role: string }

export interface Look {
  id: string;
  title: string;
  occasion: string;
  rationale: string;
  coordination: string;
  finishing: string;
  tip: string;
  score: number;
  scoreNote: string;
  items: LookItem[];
  saved: boolean;
  createdAt: number;
}

export interface PlanEntry { id: string; lookId: string; date: string; note: string }

export interface FitScoreCategoryRating {
  score: number;
  reason: string;
}

export interface FitScoreCategoryScores {
  colourCoordination: FitScoreCategoryRating;
  topBottomCompatibility: FitScoreCategoryRating;
  clothingProportions: FitScoreCategoryRating;
  overallAesthetic: FitScoreCategoryRating;
  footwearCompatibility: FitScoreCategoryRating;
  accessories: FitScoreCategoryRating;
  occasionSuitability: FitScoreCategoryRating;
  layeringAndStyling: FitScoreCategoryRating;
  overallCoherence: FitScoreCategoryRating;
}

export interface FitScoreUpgradeItem {
  id: string;
  title: string;
  area: "top" | "bottom" | "footwear" | "outerwear" | "accessories" | "colour" | "layering" | "silhouette";
  suggestion: string;
  whyItImproves: string;
  priority: "high" | "medium" | "polish";
}

export interface FitScoreWardrobeMatch {
  wardrobeItemId: string;
  itemName: string;
  replacesOrAdds: string;
  whyItWorks: string;
  stylingTip: string;
}

export interface FitScoreMissingPiece {
  id: string;
  title: string;
  category:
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
  recommendedColor: string;
  colorHex: string;
  fit: string;
  whyItMatches: string;
  howItImproves: string;
  searchQueries: string[];
  estimatedBudgetInr: number;
}

export interface FitScoreAnalysis {
  id: string;
  overallScore: number;
  headline: string;
  detectedPieces: string[];
  summaryExplanation: string;
  subjectiveNote: string;
  uncertaintyNotes: string[];
  categories: FitScoreCategoryScores;
  strengths: string[];
  weaknesses: string[];
  upgrades: FitScoreUpgradeItem[];
  wardrobeMatches: FitScoreWardrobeMatch[];
  missingPieces: FitScoreMissingPiece[];
  occasion: string;
  stylePreference: string;
  createdAt: number;
  usedAi: boolean;
}

export interface FitScoreHistoryEntry {
  id: string;
  imageThumb: string;
  occasion: string;
  stylePreference: string;
  analysis: FitScoreAnalysis;
  createdAt: number;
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

export interface SharedFitRecord {
  id: string;
  authorName: string;
  kind: "fitscore" | "battle";
  occasion: string;
  stylePreference: string;
  createdAt: number;
  fitscore?: {
    imageThumb: string;
    overallScore: number;
    headline: string;
    summaryExplanation: string;
    strengths: string[];
    categories: FitScoreCategoryScores;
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
    votes: Record<string, number>;
  };
}
