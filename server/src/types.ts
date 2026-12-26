export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash?: string;
  avatar?: string;
  googleId?: string;
  provider: "email" | "google";
  createdAt: string;
  updatedAt: string;
}

export type SafeUser = Omit<UserRecord, "passwordHash">;

export type GarmentType =
  | "tee" | "shirt" | "knit" | "hoodie"
  | "trousers" | "jeans" | "shorts" | "skirt"
  | "jacket" | "leather_jacket" | "coat" | "blazer"
  | "dress"
  | "sneakers" | "boots" | "loafers"
  | "bag" | "scarf" | "cap";

export interface WardrobeItemRecord {
  id: string;
  userId: string;
  name: string;
  type: GarmentType;
  colorName: string;
  colorHex: string;
  notes: string;
  image: string;
  cutout?: string;
  price?: number;
  wearCount?: number;
  lastWorn?: number;
  createdAt: number;
}

export interface LookItemRecord {
  itemId: string;
  role: string;
}

export interface LookRecord {
  id: string;
  userId: string;
  title: string;
  occasion: string;
  rationale: string;
  coordination: string;
  finishing: string;
  tip: string;
  score: number;
  scoreNote: string;
  items: LookItemRecord[];
  saved: boolean;
  createdAt: number;
}

export interface PlanRecord {
  id: string;
  userId: string;
  lookId: string;
  date: string;
  note: string;
  createdAt: number;
}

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

export interface FitScoreHistoryRecord {
  id: string;
  userId: string;
  imageThumb: string;
  occasion: string;
  stylePreference: string;
  analysis: FitScoreAnalysis;
  createdAt: number;
}

export interface SharedFitRecord {
  id: string;
  userId: string;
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

export interface DatabaseSchema {
  users: UserRecord[];
  wardrobe: WardrobeItemRecord[];
  looks: LookRecord[];
  plans: PlanRecord[];
  fitscores?: FitScoreHistoryRecord[];
  sharedFits?: SharedFitRecord[];
}

