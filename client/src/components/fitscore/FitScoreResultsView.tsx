import { OutfitExtractorModal, type ExtractedPieceDraft } from "@/components/site/OutfitExtractorModal";
import { Thumb } from "@/components/site/studio-ui";
import { Button } from "@/components/ui/button";
import { api, type MatchBuyProduct, type MatchBuyRegionInfo } from "@/lib/api";
import { downloadFitScoreCardPng } from "@/lib/shareCard";
import { actions, useStore } from "@/lib/store";
import { GARMENT_TYPES, type FitRescoreComparison, type FitScoreAnalysis, type FitScoreMissingPiece, type WardrobeItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  HelpCircle,
  Layers,
  Loader2,
  PackageCheck,
  PackageX,
  RefreshCw,
  Send,
  Share2,
  Shirt,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Truck,
  Upload,
  WandSparkles,
} from "lucide-react";
import * as React from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { processSelectedOutfitFile } from "./FitScoreUploadCard";

const CATEGORY_LABELS: Array<{ key: keyof FitScoreAnalysis["categories"]; label: string }> = [
  { key: "colourCoordination", label: "Colour Coordination" },
  { key: "topBottomCompatibility", label: "Top & Bottom Compatibility" },
  { key: "clothingProportions", label: "Clothing Proportions" },
  { key: "overallAesthetic", label: "Overall Aesthetic" },
  { key: "footwearCompatibility", label: "Footwear Compatibility" },
  { key: "accessories", label: "Accessories" },
  { key: "occasionSuitability", label: "Occasion Suitability" },
  { key: "layeringAndStyling", label: "Layering & Styling" },
  { key: "overallCoherence", label: "Overall Coherence" },
];

const BUDGET_PRESETS = [
  { label: "Under ₹1,500", value: 1500 },
  { label: "Under ₹2,500", value: 2500 },
  { label: "Under ₹4,000", value: 4000 },
];

const COUNTRY_OPTIONS = [
  { value: "IN", label: "India (INR ₹)" },
  { value: "US", label: "United States (USD $)" },
  { value: "GB", label: "United Kingdom (GBP £)" },
  { value: "AE", label: "United Arab Emirates (AED)" },
  { value: "SG", label: "Singapore (SGD)" },
];

function formatPrice(amount: number, currency: string): string {
  const c = currency.toUpperCase();
  if (c === "INR") return `₹${amount.toLocaleString("en-IN")}`;
  if (c === "USD") return `$${amount.toLocaleString("en-US")}`;
  if (c === "GBP") return `£${amount.toLocaleString("en-GB")}`;
  return `${c} ${amount.toLocaleString()}`;
}

export interface FitScoreResultsViewProps {
  analysis: FitScoreAnalysis;
  image: string;
  historyId?: string;
  onAnalysisUpdated: (next: FitScoreAnalysis) => void;
  onRescorePromoted?: (next: FitScoreAnalysis, nextImage: string, nextRecordId?: string) => void;
}

export function FitScoreResultsView({
  analysis,
  image,
  historyId,
  onAnalysisUpdated,
  onRescorePromoted,
}: FitScoreResultsViewProps) {
  const wardrobeItems = useStore(s => s.items);
  const wardrobeMap = React.useMemo(
    () => new Map(wardrobeItems.map(i => [i.id, i])),
    [wardrobeItems]
  );

  // Regenerate Upgrade My Fit state
  const [regenBusy, setRegenBusy] = React.useState(false);

  // My Wardrobe First — Interactive Combo Preview state
  const [selectedComboItems, setSelectedComboItems] = React.useState<WardrobeItem[]>([]);
  const [comboFeedback, setComboFeedback] = React.useState<string | null>(null);
  const [comboBusy, setComboBusy] = React.useState(false);
  const [showAllClosetPicker, setShowAllClosetPicker] = React.useState(false);

  // Complete Your Fit — Smart Shopping state
  const [activeMissingIdx, setActiveMissingIdx] = React.useState(0);
  const [maxBudgetInr, setMaxBudgetInr] = React.useState<number>(2500);
  const [country, setCountry] = React.useState<string>("IN");
  const [postalCode, setPostalCode] = React.useState<string>("");
  const [shopBusy, setShopBusy] = React.useState(false);
  const [shopResults, setShopResults] = React.useState<MatchBuyProduct[] | null>(null);
  const [shopRegion, setShopRegion] = React.useState<MatchBuyRegionInfo | null>(null);
  const [shopProviders, setShopProviders] = React.useState<string[]>([]);
  const [shopFilteredCount, setShopFilteredCount] = React.useState<number>(0);
  const [shopError, setShopError] = React.useState<string | null>(null);

  // Interactive Stylist Follow-up state
  const [followUpBusy, setFollowUpBusy] = React.useState(false);
  const [followUpInput, setFollowUpInput] = React.useState("");
  const [followUpHistory, setFollowUpHistory] = React.useState<
    Array<{ id: string; promptLabel: string; reply: string; suggestedItems: WardrobeItem[] }>
  >([]);

  // Save Worn Pieces to Wardrobe Modal
  const [extractorOpen, setExtractorOpen] = React.useState(false);

  // Shareable Card & Public Link
  const [cardBusy, setCardBusy] = React.useState(false);
  const [shareBusy, setShareBusy] = React.useState(false);
  const [shareUrl, setShareUrl] = React.useState<string | null>(null);

  // Before vs After Re-Score
  const [rescoreImage, setRescoreImage] = React.useState<string | null>(null);
  const [rescoreBusy, setRescoreBusy] = React.useState(false);
  const [rescoreResult, setRescoreResult] = React.useState<FitRescoreComparison | null>(null);

  const activeMissingPiece: FitScoreMissingPiece | undefined =
    analysis.missingPieces[activeMissingIdx] || analysis.missingPieces[0];

  // Reset sub-panels cleanly when analysis changes
  React.useEffect(() => {
    setActiveMissingIdx(0);
    setShopResults(null);
    setShopError(null);
    setSelectedComboItems([]);
    setComboFeedback(null);
    setFollowUpHistory([]);
    setShareUrl(null);
    setRescoreResult(null);
    setRescoreImage(null);
  }, [analysis.id]);

  const handleSaveExtractedPieces = (pieces: ExtractedPieceDraft[]) => {
    if (pieces.length === 0) return;
    const now = Date.now();
    const toAdd: WardrobeItem[] = pieces.map((p, idx) => ({
      id: p.id || `item_${now}_${idx}`,
      name: p.name,
      type: p.type,
      colorName: p.colorName,
      colorHex: p.colorHex,
      notes: p.notes || (p.fabric ? `Fabric: ${p.fabric}` : "Saved from FitScore AI"),
      image: p.image,
      createdAt: now - idx,
    }));
    void actions.addItems(toAdd);
    setExtractorOpen(false);
    toast.success(`Saved ${toAdd.length} piece${toAdd.length === 1 ? "" : "s"} to your Wardrobe!`);
  };

  const handleDownloadCard = async () => {
    setCardBusy(true);
    try {
      await downloadFitScoreCardPng(analysis, image);
      toast.success("FitScore Verdict Card downloaded!");
    } catch {
      toast.error("Could not generate PNG card.");
    } finally {
      setCardBusy(false);
    }
  };

  const handleCreateShareLink = async () => {
    setShareBusy(true);
    try {
      const res = await api.fitscore.createShare({
        kind: "fitscore",
        occasion: analysis.occasion,
        stylePreference: analysis.stylePreference,
        fitscore: {
          imageThumb: image.length < 400_000 ? image : "",
          overallScore: analysis.overallScore,
          headline: analysis.headline,
          summaryExplanation: analysis.summaryExplanation,
          strengths: analysis.strengths,
          categories: analysis.categories,
        },
      });
      const url = `${window.location.origin}/share/${res.share.id}`;
      setShareUrl(url);
      await navigator.clipboard?.writeText(url).catch(() => {});
      toast.success("Shareable FitScore link created & copied!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create share link.");
    } finally {
      setShareBusy(false);
    }
  };

  const handleRescoreFile = async (file?: File) => {
    if (!file) return;
    setRescoreBusy(true);
    try {
      const { full, thumb } = await processSelectedOutfitFile(file);
      setRescoreImage(full);
      const res = await api.fitscore.rescore({
        newImage: full,
        newImageThumb: thumb,
        previousAnalysis: analysis,
        wardrobeItems: toCompactWardrobe(),
        saveToHistory: true,
      });
      setRescoreResult(res.comparison);
      if (res.record) {
        void actions.addFitScore(res.record);
      }
      toast.success(`Re-scored: ${res.comparison.newScore.toFixed(1)}/10 (${res.comparison.scoreDelta >= 0 ? "+" : ""}${res.comparison.scoreDelta.toFixed(1)})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not re-score adjusted outfit.");
    } finally {
      setRescoreBusy(false);
    }
  };

  const toCompactWardrobe = () =>
    wardrobeItems.map(i => ({
      id: i.id,
      name: i.name,
      type: i.type,
      colorName: i.colorName,
      colorHex: i.colorHex,
      notes: i.notes,
    }));

  const handleRegenerateUpgrades = async () => {
    setRegenBusy(true);
    try {
      const res = await api.fitscore.regenerateUpgrades({
        image,
        detectedPieces: analysis.detectedPieces,
        weaknesses: analysis.weaknesses,
        previousUpgrades: analysis.upgrades.map(u => u.title),
        occasion: analysis.occasion,
        stylePreference: analysis.stylePreference,
        wardrobeItems: toCompactWardrobe(),
        historyId,
      });

      const updated: FitScoreAnalysis = {
        ...analysis,
        upgrades: res.upgrades.length > 0 ? res.upgrades : analysis.upgrades,
        wardrobeMatches:
          res.wardrobeMatches.length > 0 ? res.wardrobeMatches : analysis.wardrobeMatches,
      };
      onAnalysisUpdated(updated);
      toast.success("Generated fresh upgrade ideas!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not regenerate upgrade ideas.");
    } finally {
      setRegenBusy(false);
    }
  };

  const handleTryCombo = async (item: WardrobeItem) => {
    const already = selectedComboItems.some(i => i.id === item.id);
    const nextList = already
      ? selectedComboItems.filter(i => i.id !== item.id)
      : [...selectedComboItems.slice(-2), item];

    setSelectedComboItems(nextList);

    if (nextList.length === 0) {
      setComboFeedback(null);
      return;
    }

    setComboBusy(true);
    try {
      const res = await api.fitscore.followUp({
        action: "try_combo",
        analysis,
        selectedWardrobeItemId: item.id,
        wardrobeItems: toCompactWardrobe(),
      });
      setComboFeedback(res.reply);
    } catch {
      setComboFeedback(
        `Previewing ${item.colorName} ${item.name} (${GARMENT_TYPES[item.type]?.label || item.type}) with your outfit. Check colour contrast and silhouette balance side by side above.`
      );
    } finally {
      setComboBusy(false);
    }
  };

  const runShoppingSearch = async (piece?: FitScoreMissingPiece, budgetOverride?: number) => {
    const target = piece || activeMissingPiece;
    if (!target) {
      toast.info("Your outfit didn't require any missing purchase items.");
      return;
    }

    const effectiveBudget = budgetOverride ?? maxBudgetInr;
    if (budgetOverride !== undefined) {
      setMaxBudgetInr(budgetOverride);
    }

    setShopBusy(true);
    setShopError(null);
    try {
      const res = await api.fitscore.shopMissing({
        missingPiece: target,
        detectedPieces: analysis.detectedPieces,
        preferences: {
          maxBudgetInr: effectiveBudget,
          country,
          postalCode: postalCode.trim() || undefined,
        },
      });
      setShopResults(res.results);
      setShopRegion(res.region);
      setShopProviders(res.providersQueried);
      setShopFilteredCount(res.filteredOutByBudgetCount);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Product search is temporarily unavailable.";
      setShopError(msg);
      setShopResults([]);
    } finally {
      setShopBusy(false);
    }
  };

  const runFollowUp = async (
    action: "why_score" | "another_alternative" | "use_wardrobe" | "improve_further" | "custom",
    label: string,
    question?: string
  ) => {
    setFollowUpBusy(true);
    try {
      const res = await api.fitscore.followUp({
        action,
        question,
        analysis,
        wardrobeItems: toCompactWardrobe(),
      });
      const suggestedItems = res.suggestedWardrobeItemIds
        .map(id => wardrobeMap.get(id))
        .filter((i): i is WardrobeItem => Boolean(i));

      setFollowUpHistory(prev => [
        { id: `${Date.now()}`, promptLabel: label, reply: res.reply, suggestedItems },
        ...prev,
      ]);
      if (action === "custom") setFollowUpInput("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reach FitScore AI right now.");
    } finally {
      setFollowUpBusy(false);
    }
  };

  const scorePct = Math.min(100, Math.max(0, analysis.overallScore * 10));
  const ringCircumference = 2 * Math.PI * 46;
  const ringOffset = ringCircumference * (1 - scorePct / 100);

  return (
    <div className="space-y-10">
      {/* 5. OVERALL FITSCORE HERO CARD */}
      <section className="rounded-3xl border border-border bg-card p-6 md:p-8 shadow-xs">
        <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
          {/* Photo + Gauge */}
          <div className="flex flex-col items-center gap-5">
            <div className="relative aspect-[3/4] w-full max-w-[220px] overflow-hidden rounded-2xl border border-border bg-background">
              <img src={image} alt="Scored outfit" className="h-full w-full object-cover" />
            </div>

            <div className="flex items-center gap-4 rounded-2xl border border-border bg-background/80 px-5 py-3.5">
              <div className="relative flex size-24 items-center justify-center">
                <svg className="size-24 -rotate-90" viewBox="0 0 104 104">
                  <circle
                    cx="52"
                    cy="52"
                    r="46"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    className="text-border"
                  />
                  <circle
                    cx="52"
                    cy="52"
                    r="46"
                    fill="none"
                    stroke="#F26A4B"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-700"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-serif text-3xl leading-none tracking-tight">
                    {analysis.overallScore.toFixed(1)}
                  </span>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                    / 10
                  </span>
                </div>
              </div>
              <div>
                <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-[#F26A4B]">
                  FitScore AI
                </p>
                <p className="mt-0.5 text-xs font-medium text-foreground">{analysis.occasion}</p>
                <p className="text-[11px] text-muted-foreground">{analysis.stylePreference}</p>
              </div>
            </div>
          </div>

          {/* Verdict & Explanations */}
          <div className="flex flex-col justify-between space-y-5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
                Overall Outfit Verdict
              </p>
              <h2 className="mt-2 font-serif text-3xl leading-[1.08] tracking-[-0.03em] md:text-4xl">
                {analysis.headline}
              </h2>
              <p className="mt-4 text-sm leading-7 text-foreground/90">
                {analysis.summaryExplanation}
              </p>

              {analysis.detectedPieces.length > 0 && (
                <div className="mt-5">
                  <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
                    Visible Pieces Spotted
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.detectedPieces.map((piece, idx) => (
                      <span
                        key={idx}
                        className="rounded-full border border-border bg-background px-3 py-1 text-xs text-foreground"
                      >
                        {piece}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Honesty / Uncertainty & Subjectivity Disclosures */}
            <div className="grid gap-3 border-t border-border pt-5 sm:grid-cols-2">
              <div className="rounded-xl border border-border/80 bg-background/60 p-3.5 text-xs leading-5 text-muted-foreground">
                <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-foreground">
                  <HelpCircle className="size-3.5 text-[#F26A4B]" />
                  Photo Limits &amp; Honesty Note
                </p>
                <ul className="mt-1.5 space-y-1">
                  {analysis.uncertaintyNotes.map((note, idx) => (
                    <li key={idx}>• {note}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-border/80 bg-background/60 p-3.5 text-xs leading-5 text-muted-foreground">
                <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-foreground">
                  <Sparkles className="size-3.5 text-[#F26A4B]" />
                  Style Perspective
                </p>
                <p className="mt-1.5">{analysis.subjectiveNote}</p>
              </div>
            </div>

            {/* Quick Actions Bar: Save to Wardrobe + Export Card + Share Link */}
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setExtractorOpen(true)}
                className="gap-1.5 text-xs"
              >
                <Shirt className="size-3.5 text-[#F26A4B]" />
                Save worn pieces to Wardrobe
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cardBusy}
                onClick={handleDownloadCard}
                className="gap-1.5 text-xs"
              >
                <Download className="size-3.5" />
                {cardBusy ? "Exporting PNG..." : "Download Verdict Card"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={shareBusy}
                onClick={handleCreateShareLink}
                className="gap-1.5 text-xs"
              >
                <Share2 className="size-3.5" />
                {shareBusy ? "Creating link..." : "Share Verdict Link"}
              </Button>
            </div>

            {shareUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F26A4B]/30 bg-[#F26A4B]/5 px-3.5 py-2.5 text-xs">
                <span className="truncate font-mono text-[11px] text-foreground">{shareUrl}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(shareUrl);
                      toast.success("Copied link!");
                    }}
                    className="inline-flex items-center gap-1 font-medium text-[#F26A4B] hover:underline"
                  >
                    <Check className="size-3" /> Copy
                  </button>
                  <a href={shareUrl} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground">
                    Open ↗
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 6. DETAILED 9-CATEGORY SCORE BREAKDOWN */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              9-Point Breakdown
            </p>
            <h3 className="mt-1 font-serif text-2xl tracking-[-0.03em] md:text-3xl">
              Category Score Breakdown
            </h3>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CATEGORY_LABELS.map(({ key, label }) => {
            const metric = analysis.categories[key];
            return (
              <div key={key} className="rounded-2xl border border-border bg-card p-5 space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h4 className="text-xs font-semibold text-foreground">{label}</h4>
                  <span className="font-mono text-sm font-semibold text-[#F26A4B]">
                    {metric.score.toFixed(1)}
                    <span className="text-[10px] font-normal text-muted-foreground">/10</span>
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-accent">
                  <div
                    className="h-full rounded-full bg-[#F26A4B] transition-all duration-500"
                    style={{ width: `${Math.min(100, metric.score * 10)}%` }}
                  />
                </div>
                <p className="text-xs leading-5 text-muted-foreground">{metric.reason}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. OUTFIT STRENGTHS & WEAKNESSES */}
      <section className="grid gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-500" />
            <h3 className="font-serif text-2xl tracking-[-0.02em]">What’s Working Well</h3>
          </div>
          <ul className="space-y-2.5 text-sm leading-6 text-muted-foreground">
            {analysis.strengths.map((s, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald-500" />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 text-[#F26A4B]" />
            <h3 className="font-serif text-2xl tracking-[-0.02em]">Opportunities to Elevate</h3>
          </div>
          <ul className="space-y-2.5 text-sm leading-6 text-muted-foreground">
            {analysis.weaknesses.map((w, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#F26A4B]" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 8. UPGRADE MY FIT */}
      <section className="rounded-2xl border border-border bg-card p-6 md:p-8 space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
              Actionable Styling Tweaks
            </p>
            <h3 className="mt-1 font-serif text-3xl tracking-[-0.03em]">Upgrade My Fit</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Targeted tweaks to proportion, colour balance, layering, and footwear — focused on styling your existing outfit before buying anything new.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={regenBusy}
            onClick={handleRegenerateUpgrades}
            className="gap-1.5 shrink-0 text-xs"
          >
            <RefreshCw className={cn("size-3.5", regenBusy && "animate-spin")} />
            {regenBusy ? "Generating..." : "Regenerate suggestions"}
          </Button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {analysis.upgrades.map(u => (
            <div
              key={u.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-background/60 p-5 space-y-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full border border-border bg-card px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
                    {u.area}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-wider",
                      u.priority === "high"
                        ? "bg-[#F26A4B]/15 text-[#F26A4B]"
                        : "bg-accent text-muted-foreground"
                    )}
                  >
                    {u.priority === "high" ? "High impact" : u.priority === "polish" ? "Quick polish" : "Refinement"}
                  </span>
                </div>
                <h4 className="mt-3 font-serif text-xl tracking-[-0.02em] text-foreground">
                  {u.title}
                </h4>
                <p className="mt-1.5 text-xs leading-5 text-foreground/90">{u.suggestion}</p>
                <p className="mt-2.5 rounded-lg bg-card p-2.5 text-xs leading-5 text-muted-foreground">
                  <strong className="font-medium text-foreground">Why it improves the outfit:</strong>{" "}
                  {u.whyItImproves}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={followUpBusy}
                  onClick={() =>
                    void runFollowUp(
                      "another_alternative",
                      `Alternative for "${u.title}"`,
                      `Give me a different styling alternative for: ${u.title} (${u.suggestion})`
                    )
                  }
                  className="text-[11px] font-medium text-[#F26A4B] hover:underline"
                >
                  Show another alternative →
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* BEFORE VS AFTER RE-SCORE MY UPGRADE */}
      <section className="rounded-2xl border border-border bg-card p-6 md:p-8 space-y-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
              <TrendingUp className="size-3.5" />
              Before vs After Progress
            </p>
            <h3 className="mt-1 font-serif text-2xl tracking-[-0.03em] md:text-3xl">
              Try a tweak &amp; Re-Score
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Changed shoes, added a layer, or adjusted proportions? Upload your updated look to measure your score delta.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:opacity-90">
              {rescoreBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
              <span>{rescoreBusy ? "Re-scoring..." : "Upload Adjusted Look"}</span>
              <input
                type="file"
                accept="image/*"
                disabled={rescoreBusy}
                className="hidden"
                onChange={e => {
                  void handleRescoreFile(e.target.files?.[0]);
                  if (e.target) e.target.value = "";
                }}
              />
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground hover:bg-accent">
              <Camera className="size-3.5" />
              <span>Camera</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={rescoreBusy}
                className="hidden"
                onChange={e => {
                  void handleRescoreFile(e.target.files?.[0]);
                  if (e.target) e.target.value = "";
                }}
              />
            </label>
          </div>
        </div>

        {rescoreResult && rescoreImage && (
          <div className="rounded-2xl border border-[#F26A4B]/40 bg-background/70 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="font-serif text-2xl tracking-[-0.02em]">{rescoreResult.comparisonHeadline}</h4>
                <p className="mt-1 text-xs text-muted-foreground">{rescoreResult.comparisonSummary}</p>
              </div>
              <span
                className={cn(
                  "rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold",
                  rescoreResult.scoreDelta >= 0
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                )}
              >
                {rescoreResult.previousScore.toFixed(1)} → {rescoreResult.newScore.toFixed(1)} (
                {rescoreResult.scoreDelta >= 0 ? "+" : ""}
                {rescoreResult.scoreDelta.toFixed(1)})
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
                <img src={image} alt="Before look" className="h-24 w-20 rounded-lg object-cover border border-border" />
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Before</p>
                  <p className="font-serif text-3xl">{rescoreResult.previousScore.toFixed(1)}<span className="text-xs text-muted-foreground">/10</span></p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-[#F26A4B]/40 bg-card p-3">
                <img src={rescoreImage} alt="After look" className="h-24 w-20 rounded-lg object-cover border border-border" />
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#F26A4B]">After Adjustment</p>
                  <p className="font-serif text-3xl">{rescoreResult.newScore.toFixed(1)}<span className="text-xs text-muted-foreground">/10</span></p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  What Improved
                </p>
                <ul className="mt-1.5 space-y-1 text-muted-foreground">
                  {rescoreResult.whatImproved.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              </div>
              {rescoreResult.stillToPolish.length > 0 && (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Optional Next Polish
                  </p>
                  <ul className="mt-1.5 space-y-1 text-muted-foreground">
                    {rescoreResult.stillToPolish.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {onRescorePromoted && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onRescorePromoted(rescoreResult.newAnalysis, rescoreImage, rescoreResult.newAnalysis.id)}
                  className="text-xs"
                >
                  Open Full Breakdown for Adjusted Look →
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 9. MY WARDROBE FIRST */}
      <section className="rounded-2xl border border-border bg-card p-6 md:p-8 space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
              Zero-Spend Closet Match
            </p>
            <h3 className="mt-1 font-serif text-3xl tracking-[-0.03em]">My Wardrobe First</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {wardrobeItems.length > 0
                ? `FitScore checked your ${wardrobeItems.length} owned Fitynx closet piece${wardrobeItems.length === 1 ? "" : "s"} before recommending any purchases.`
                : "Your Fitynx wardrobe is currently empty — upload your own clothes to unlock owned-closet matches first."}
            </p>
          </div>
          {wardrobeItems.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowAllClosetPicker(v => !v)}
              className="gap-1.5 text-xs shrink-0"
            >
              <Shirt className="size-3.5" />
              {showAllClosetPicker ? "Hide closet drawer" : "Browse all my pieces"}
            </Button>
          )}
        </div>

        {/* AI-matched owned items */}
        {analysis.wardrobeMatches.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {analysis.wardrobeMatches.map(match => {
              const realItem = wardrobeMap.get(match.wardrobeItemId);
              if (!realItem) return null;
              const isSelected = selectedComboItems.some(i => i.id === realItem.id);

              return (
                <div
                  key={match.wardrobeItemId}
                  className={cn(
                    "flex flex-col justify-between rounded-2xl border bg-background/70 p-4 transition-all",
                    isSelected ? "border-[#F26A4B] ring-2 ring-[#F26A4B]/25" : "border-border"
                  )}
                >
                  <div>
                    <div className="flex items-start gap-3.5">
                      <Thumb item={realItem} className="size-20 shrink-0 border border-border" />
                      <div className="min-w-0 flex-1">
                        <span className="inline-block rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                          Owned in Wardrobe
                        </span>
                        <h4 className="mt-1.5 truncate text-sm font-semibold text-foreground">
                          {realItem.name}
                        </h4>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span
                            className="inline-block size-2.5 rounded-full border border-border"
                            style={{ backgroundColor: realItem.colorHex }}
                          />
                          <span>
                            {realItem.colorName} · {GARMENT_TYPES[realItem.type]?.label || realItem.type}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] font-medium text-[#F26A4B]">
                          {match.replacesOrAdds}
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-5 text-muted-foreground">
                      <strong className="text-foreground">Why it works:</strong> {match.whyItWorks}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">
                      <strong className="text-foreground">Tip:</strong> {match.stylingTip}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant={isSelected ? "default" : "outline"}
                    onClick={() => void handleTryCombo(realItem)}
                    className="mt-4 w-full gap-1.5 text-xs"
                  >
                    <WandSparkles className="size-3.5" />
                    {isSelected ? "Selected in Preview" : "Try this combination"}
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-background/50 p-5 text-xs leading-6 text-muted-foreground">
            {wardrobeItems.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  No clothes are uploaded to your Fitynx wardrobe yet, so no owned alternatives could be matched. We never invent items you don’t own.
                </span>
                <Link
                  href="/app"
                  className="inline-flex items-center gap-1 font-medium text-[#F26A4B] hover:underline"
                >
                  Upload to Wardrobe <ArrowRight className="size-3.5" />
                </Link>
              </div>
            ) : (
              <span>
                None of your currently uploaded wardrobe items cleanly solved the styling gap for this look — you can still preview any piece manually above or check curated affordable upgrades below.
              </span>
            )}
          </div>
        )}

        {/* Manual closet picker */}
        {showAllClosetPicker && wardrobeItems.length > 0 && (
          <div className="space-y-2 rounded-xl border border-border bg-background/50 p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              Click any piece from your closet to try with this outfit
            </p>
            <div className="flex gap-2.5 overflow-x-auto pb-2">
              {wardrobeItems.map(item => {
                const active = selectedComboItems.some(i => i.id === item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleTryCombo(item)}
                    className={cn(
                      "flex w-24 shrink-0 flex-col items-center rounded-xl border p-2 text-center transition-all",
                      active
                        ? "border-[#F26A4B] bg-[#F26A4B]/10"
                        : "border-border bg-card hover:border-foreground/40"
                    )}
                  >
                    <Thumb item={item} className="size-14" />
                    <span className="mt-1.5 line-clamp-1 text-[10px] font-medium text-foreground">
                      {item.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Live Combination Swap Preview */}
        {selectedComboItems.length > 0 && (
          <div className="rounded-2xl border border-[#F26A4B]/40 bg-[#F26A4B]/5 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F26A4B]">
                  Interactive Combination Preview
                </p>
                <h4 className="mt-1 font-serif text-xl tracking-[-0.02em]">
                  Your Outfit + {selectedComboItems.map(i => i.name).join(" + ")}
                </h4>
              </div>
              <Link
                href={`/app/stylist?items=${encodeURIComponent(selectedComboItems.map(i => i.id).join(","))}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:border-primary"
              >
                <Layers className="size-3.5 text-[#F26A4B]" />
                Open pieces in Outfit Canvas
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="w-28 overflow-hidden rounded-xl border border-border bg-card">
                <img src={image} alt="Base outfit" className="aspect-[3/4] w-full object-cover" />
              </div>
              <span className="font-serif text-2xl text-[#F26A4B]">+</span>
              {selectedComboItems.map(item => (
                <div
                  key={item.id}
                  className="flex w-28 flex-col items-center rounded-xl border border-border bg-card p-2 text-center"
                >
                  <Thumb item={item} className="size-20 w-full" />
                  <span className="mt-1.5 line-clamp-1 text-[11px] font-medium text-foreground">
                    {item.name}
                  </span>
                  <span className="text-[10px] text-muted-foreground">{item.colorName}</span>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-border bg-card p-3.5 text-xs leading-6 text-foreground">
              {comboBusy ? (
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" /> Evaluating how this combination shifts your FitScore...
                </span>
              ) : (
                comboFeedback
              )}
            </div>
          </div>
        )}
      </section>

      {/* 10. COMPLETE YOUR FIT — SMART SHOPPING */}
      <section className="rounded-2xl border border-border bg-card p-6 md:p-8 space-y-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
              Smart Shopping · Affordable Picks First
            </p>
            <h3 className="mt-1 font-serif text-3xl tracking-[-0.03em]">Complete Your Fit</h3>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">
              If your wardrobe doesn’t cover a missing element, search verified retail stores for real, budget-friendly pieces — never fabricated prices or mock links.
            </p>
          </div>
        </div>

        {analysis.missingPieces.length > 0 ? (
          <>
            {/* Missing Piece Selector */}
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {analysis.missingPieces.map((piece, idx) => {
                const isActive = idx === activeMissingIdx;
                return (
                  <button
                    key={piece.id}
                    type="button"
                    onClick={() => {
                      setActiveMissingIdx(idx);
                      setShopResults(null);
                    }}
                    className={cn(
                      "flex flex-col justify-between rounded-xl border p-4 text-left transition-all",
                      isActive
                        ? "border-[#F26A4B] bg-[#F26A4B]/5 ring-1 ring-[#F26A4B]/40"
                        : "border-border bg-background/60 hover:border-foreground/30"
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <span
                            className="size-3 rounded-full border border-border"
                            style={{ backgroundColor: piece.colorHex }}
                          />
                          {piece.recommendedColor}
                        </span>
                        <span className="font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
                          ~₹{piece.estimatedBudgetInr.toLocaleString("en-IN")}
                        </span>
                      </div>
                      <h4 className="mt-2 font-serif text-lg tracking-[-0.02em] text-foreground">
                        {piece.title}
                      </h4>
                      <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                        {piece.whyItMatches}
                      </p>
                    </div>
                    <p className="mt-3 text-[11px] font-medium text-[#F26A4B]">
                      {isActive ? "Selected for search" : "Click to shop this piece"}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Budget & Region Filter Bar */}
            {activeMissingPiece && (
              <div className="rounded-xl border border-border bg-background/60 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {BUDGET_PRESETS.map(p => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setMaxBudgetInr(p.value)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs transition-all",
                          maxBudgetInr === p.value
                            ? "border-primary bg-primary text-primary-foreground font-medium"
                            : "border-border bg-card text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                    <label className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs">
                      <span className="text-muted-foreground">Max ₹</span>
                      <input
                        type="number"
                        min={300}
                        step={100}
                        value={maxBudgetInr}
                        onChange={e => setMaxBudgetInr(Math.max(300, Number(e.target.value) || 2500))}
                        className="w-16 bg-transparent text-xs font-mono focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={country}
                      onChange={e => setCountry(e.target.value)}
                      className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
                    >
                      {COUNTRY_OPTIONS.map(c => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={postalCode}
                      onChange={e => setPostalCode(e.target.value)}
                      placeholder="PIN / Postal code"
                      className="w-32 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/70"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={shopBusy}
                      onClick={() => void runShoppingSearch(activeMissingPiece)}
                      className="gap-1.5 text-xs"
                    >
                      {shopBusy ? <Loader2 className="size-3.5 animate-spin" /> : <ShoppingBag className="size-3.5" />}
                      {shopBusy ? "Searching stores..." : "Find Affordable Products"}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Live Retail Results */}
            {shopError && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive">
                {shopError}
              </div>
            )}

            {shopResults !== null && !shopBusy && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {shopResults.length > 0
                      ? `Showing ${shopResults.length} real product${shopResults.length === 1 ? "" : "s"} under ₹${maxBudgetInr.toLocaleString("en-IN")}${
                          shopFilteredCount > 0 ? ` (${shopFilteredCount} over-budget excluded)` : ""
                        }.`
                      : `No live products matched under ₹${maxBudgetInr.toLocaleString("en-IN")}.`}
                  </span>
                  {shopProviders.length > 0 && (
                    <span className="font-mono text-[10px]">
                      Sources: {shopProviders.slice(0, 4).join(", ")}
                    </span>
                  )}
                </div>

                {shopRegion?.note && (
                  <p className="text-[11px] text-muted-foreground">
                    Delivery context ({shopRegion.regionLabel || shopRegion.countryName}): {shopRegion.note}
                  </p>
                )}

                {shopResults.length > 0 ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {shopResults.map(product => (
                      <article
                        key={product.id}
                        className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-background/70 transition-all hover:border-primary/50"
                      >
                        <div>
                          <div className="relative aspect-[4/3] w-full overflow-hidden bg-white p-2">
                            {product.image ? (
                              <img
                                src={product.image}
                                alt={product.title}
                                loading="lazy"
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                                No product preview
                              </div>
                            )}
                            <span className="absolute top-2.5 right-2.5 rounded-full bg-card/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground shadow-xs">
                              {product.compatibilityScore}% Match
                            </span>
                          </div>

                          <div className="p-4 space-y-2">
                            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              {product.brand || product.retailer} · {product.retailer}
                            </p>
                            <h4 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                              {product.title}
                            </h4>
                            <div className="flex items-baseline gap-2">
                              <span className="font-serif text-xl text-foreground">
                                {formatPrice(product.currentPrice, product.currency)}
                              </span>
                              {product.originalPrice && product.originalPrice > product.currentPrice && (
                                <span className="text-xs text-muted-foreground line-through">
                                  {formatPrice(product.originalPrice, product.currency)}
                                </span>
                              )}
                              {product.discountPercent && product.discountPercent > 0 && (
                                <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                                  {product.discountPercent}% OFF
                                </span>
                              )}
                            </div>

                            {/* Verified Stock & Delivery Status */}
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px]",
                                  product.stockStatus === "in_stock"
                                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                    : product.stockStatus === "out_of_stock"
                                      ? "bg-destructive/10 text-destructive"
                                      : "bg-accent text-muted-foreground"
                                )}
                              >
                                {product.stockStatus === "in_stock" ? (
                                  <PackageCheck className="size-3" />
                                ) : product.stockStatus === "out_of_stock" ? (
                                  <PackageX className="size-3" />
                                ) : (
                                  <HelpCircle className="size-3" />
                                )}
                                {product.stockLabel}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] text-muted-foreground">
                                <Truck className="size-3" />
                                {product.deliveryLabel}
                              </span>
                            </div>

                            <p className="pt-1 text-xs leading-5 text-muted-foreground">
                              {product.aiReason}
                            </p>
                          </div>
                        </div>

                        <div className="border-t border-border p-3">
                          <a
                            href={product.productUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                          >
                            View on {product.retailer}
                            <ExternalLink className="size-3.5" />
                          </a>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                    Live store search found no verified items under ₹{maxBudgetInr.toLocaleString("en-IN")}. Try raising the budget slightly or switching to another missing piece above.
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="rounded-xl border border-dashed border-border p-5 text-xs text-muted-foreground">
            FitScore AI found no essential missing pieces needed to buy — focus on the zero-spend styling tweaks or wardrobe alternatives above!
          </div>
        )}
      </section>

      {/* 11. INTERACTIVE OUTFIT IMPROVEMENT */}
      <section className="rounded-2xl border border-border bg-card p-6 md:p-8 space-y-5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
            Conversational Stylist
          </p>
          <h3 className="mt-1 font-serif text-2xl tracking-[-0.03em] md:text-3xl">
            Ask FitScore AI or Refine Further
          </h3>
        </div>

        {/* Quick Interactive Action Chips */}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={followUpBusy}
            onClick={() => void runFollowUp("why_score", "Why did I get this score?")}
            className="text-xs rounded-full"
          >
            Why did I get this score?
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={followUpBusy}
            onClick={() => void runFollowUp("improve_further", "Improve this outfit further")}
            className="text-xs rounded-full"
          >
            Improve this outfit further
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={followUpBusy}
            onClick={() => void runFollowUp("use_wardrobe", "Use something from my wardrobe")}
            className="text-xs rounded-full"
          >
            Use something from my wardrobe
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={followUpBusy}
            onClick={() => void runFollowUp("another_alternative", "Show another alternative")}
            className="text-xs rounded-full"
          >
            Show another alternative
          </Button>
          {activeMissingPiece && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={shopBusy}
              onClick={() => {
                const cheaper = Math.max(800, Math.round(maxBudgetInr * 0.6));
                void runShoppingSearch(activeMissingPiece, cheaper);
                toast.info(`Searching cheaper options under ₹${cheaper.toLocaleString("en-IN")}...`);
              }}
              className="text-xs rounded-full"
            >
              Find cheaper options
            </Button>
          )}
        </div>

        {/* Custom Question Form */}
        <form
          onSubmit={e => {
            e.preventDefault();
            if (!followUpInput.trim()) return;
            void runFollowUp("custom", followUpInput.trim(), followUpInput.trim());
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={followUpInput}
            onChange={e => setFollowUpInput(e.target.value)}
            placeholder="Ask a specific question about shoes, jewellery, sleeve cuffs, or occasion..."
            className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:outline-none"
          />
          <Button type="submit" disabled={followUpBusy || !followUpInput.trim()} className="gap-1.5 text-xs">
            {followUpBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
            Ask
          </Button>
        </form>

        {/* Follow-up Reply Thread */}
        {followUpHistory.length > 0 && (
          <div className="space-y-3 pt-2">
            {followUpHistory.map(item => (
              <div
                key={item.id}
                className="rounded-xl border border-border bg-background/60 p-4 space-y-2.5"
              >
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#F26A4B]">
                  {item.promptLabel}
                </p>
                <p className="whitespace-pre-line text-xs leading-6 text-foreground">{item.reply}</p>
                {item.suggestedItems.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {item.suggestedItems.map(wardrobePiece => (
                      <button
                        key={wardrobePiece.id}
                        type="button"
                        onClick={() => void handleTryCombo(wardrobePiece)}
                        className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium hover:border-[#F26A4B]"
                      >
                        <Thumb item={wardrobePiece} className="size-6" />
                        <span>Try {wardrobePiece.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <OutfitExtractorModal
        open={extractorOpen}
        onClose={() => setExtractorOpen(false)}
        originalImage={image}
        onConfirm={handleSaveExtractedPieces}
      />
    </div>
  );
}
