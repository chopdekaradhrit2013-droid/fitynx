import { FitBattleArena } from "@/components/fitscore/FitBattleArena";
import { FitScoreResultsView } from "@/components/fitscore/FitScoreResultsView";
import { FitScoreUploadCard } from "@/components/fitscore/FitScoreUploadCard";
import { PageHeader } from "@/components/site/studio-ui";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { actions, useStore } from "@/lib/store";
import type { FitScoreAnalysis, FitScoreHistoryEntry } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  Award,
  History,
  Loader2,
  RotateCcw,
  Sparkles,
  Swords,
  Trash2,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

type FitScoreTab = "analyze" | "battle" | "history";

const LOADING_MESSAGES = [
  "Analysing your outfit...",
  "Checking colour compatibility...",
  "Exploring your wardrobe...",
  "Finding your perfect alternatives...",
];

export default function FitScorePage() {
  const wardrobeItems = useStore(s => s.items);
  const history = useStore(s => s.fitscores);

  const [tab, setTab] = React.useState<FitScoreTab>("analyze");
  const [image, setImage] = React.useState<string | null>(null);
  const [imageThumb, setImageThumb] = React.useState<string | null>(null);
  const [occasion, setOccasion] = React.useState("Everyday / Smart Casual");
  const [stylePreference, setStylePreference] = React.useState("Open / Balanced");

  const [busy, setBusy] = React.useState(false);
  const [loadingMsgIdx, setLoadingMsgIdx] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [activeAnalysis, setActiveAnalysis] = React.useState<FitScoreAnalysis | null>(null);
  const [activeRecordId, setActiveRecordId] = React.useState<string | undefined>(undefined);

  // Cycle truthful progress labels without adding any artificial wait after completion
  React.useEffect(() => {
    if (!busy) {
      setLoadingMsgIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setLoadingMsgIdx(prev => (prev + 1) % LOADING_MESSAGES.length);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [busy]);

  const handleAnalyze = async () => {
    if (!image) {
      toast.error("Please upload an outfit photo first.");
      return;
    }
    setBusy(true);
    setError(null);
    setActiveAnalysis(null);

    try {
      const res = await api.fitscore.analyze({
        image,
        imageThumb: imageThumb || undefined,
        occasion,
        stylePreference,
        wardrobeItems: wardrobeItems.map(i => ({
          id: i.id,
          name: i.name,
          type: i.type,
          colorName: i.colorName,
          colorHex: i.colorHex,
          notes: i.notes,
        })),
        saveToHistory: true,
      });

      setActiveAnalysis(res.analysis);
      if (res.record) {
        setActiveRecordId(res.record.id);
        await actions.addFitScore(res.record);
      } else {
        const localEntry: FitScoreHistoryEntry = {
          id: res.analysis.id,
          imageThumb: imageThumb || image,
          occasion: res.analysis.occasion,
          stylePreference: res.analysis.stylePreference,
          analysis: res.analysis,
          createdAt: res.analysis.createdAt,
        };
        setActiveRecordId(localEntry.id);
        await actions.addFitScore(localEntry);
      }
      toast.success(`FitScore ready: ${res.analysis.overallScore.toFixed(1)} / 10`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not analyze this outfit.";
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenHistoryEntry = (entry: FitScoreHistoryEntry) => {
    setImage(entry.imageThumb);
    setImageThumb(entry.imageThumb);
    setOccasion(entry.occasion);
    setStylePreference(entry.stylePreference);
    setActiveAnalysis(entry.analysis);
    setActiveRecordId(entry.id);
    setError(null);
    setTab("analyze");
  };

  const handleAnalysisUpdated = (updated: FitScoreAnalysis) => {
    setActiveAnalysis(updated);
    if (activeRecordId) {
      void actions.updateFitScoreAnalysis(activeRecordId, updated);
    }
  };

  return (
    <div className="space-y-8">
      {/* Hero Section */}
      <PageHeader
        eyebrow="FitScore AI · Personal Fashion Stylist"
        title="Is Your Fit Really a 10?"
        text="Upload a photo of your outfit for an honest 9-point stylist rating, zero-spend matches from your own Fitynx wardrobe first, real affordable upgrades, and side-by-side Fit Battles."
        action={
          activeAnalysis && tab === "analyze" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setActiveAnalysis(null);
                setActiveRecordId(undefined);
                setError(null);
              }}
              className="gap-1.5 text-xs shrink-0"
            >
              <RotateCcw className="size-3.5" /> Score another outfit
            </Button>
          ) : null
        }
      />

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-4">
        <button
          type="button"
          onClick={() => setTab("analyze")}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-medium transition-all",
            tab === "analyze"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-muted-foreground hover:text-foreground"
          )}
        >
          <Award className="size-3.5" />
          Outfit Critique
        </button>

        <button
          type="button"
          onClick={() => setTab("battle")}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-medium transition-all",
            tab === "battle"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-muted-foreground hover:text-foreground"
          )}
        >
          <Swords className="size-3.5" />
          Fit Battle
        </button>

        <button
          type="button"
          onClick={() => setTab("history")}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-medium transition-all",
            tab === "history"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-muted-foreground hover:text-foreground"
          )}
        >
          <History className="size-3.5" />
          History ({history.length})
        </button>
      </div>

      {/* TAB 1: OUTFIT CRITIQUE */}
      {tab === "analyze" && (
        <div className="space-y-8">
          <FitScoreUploadCard
            image={image}
            imageThumb={imageThumb}
            occasion={occasion}
            stylePreference={stylePreference}
            busy={busy}
            onImageChange={(full, thumb) => {
              setImage(full);
              setImageThumb(thumb);
              setActiveAnalysis(null);
              setActiveRecordId(undefined);
              setError(null);
            }}
            onOccasionChange={setOccasion}
            onStylePreferenceChange={setStylePreference}
            onAnalyze={handleAnalyze}
          />

          {/* Honest Progressive Loading Banner */}
          {busy && (
            <div className="rounded-2xl border border-[#F26A4B]/30 bg-card p-8 text-center shadow-xs">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#F26A4B]/12 text-[#F26A4B]">
                <Loader2 className="size-6 animate-spin" />
              </div>
              <p className="mt-4 font-serif text-2xl tracking-[-0.02em] text-foreground">
                {LOADING_MESSAGES[loadingMsgIdx]}
              </p>
              <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                Evaluating 9 styling dimensions &amp; checking your {wardrobeItems.length} closet items
              </p>
            </div>
          )}

          {/* Error & Retry */}
          {error && !busy && (
            <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-destructive/30 bg-destructive/10 p-5 sm:flex-row">
              <div className="text-xs text-destructive">
                <strong className="font-semibold">Analysis could not complete:</strong> {error}
              </div>
              <Button type="button" size="sm" variant="outline" onClick={handleAnalyze} className="shrink-0 text-xs">
                Retry analysis
              </Button>
            </div>
          )}

          {/* Results */}
          {activeAnalysis && image && !busy && (
            <FitScoreResultsView
              analysis={activeAnalysis}
              image={image}
              historyId={activeRecordId}
              onAnalysisUpdated={handleAnalysisUpdated}
              onRescorePromoted={(nextAnalysis, nextImage, nextRecordId) => {
                setActiveAnalysis(nextAnalysis);
                setImage(nextImage);
                setImageThumb(nextImage);
                setActiveRecordId(nextRecordId);
              }}
            />
          )}
        </div>
      )}

      {/* TAB 2: FIT BATTLE */}
      {tab === "battle" && <FitBattleArena />}

      {/* TAB 3: SAVED ANALYSIS HISTORY */}
      {tab === "history" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl tracking-[-0.02em]">Previous Outfit Analyses</h2>
              <p className="text-xs text-muted-foreground">
                Revisit past FitScores or permanently delete saved photos and critiques from your account.
              </p>
            </div>
            {history.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  if (window.confirm("Delete all saved FitScore analyses and photos?")) {
                    await actions.clearFitScores();
                    toast.success("FitScore history cleared");
                  }
                }}
                className="gap-1.5 text-xs text-destructive hover:text-destructive"
              >
                <Trash2 className="size-3.5" /> Clear All History
              </Button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center">
              <Sparkles className="mx-auto size-7 text-[#F26A4B]" />
              <h3 className="mt-3 font-serif text-2xl tracking-[-0.02em]">No saved critiques yet</h3>
              <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-muted-foreground">
                Your outfit analyses are saved privately here so you can compare styling tweaks over time or delete them anytime.
              </p>
              <Button type="button" size="sm" onClick={() => setTab("analyze")} className="mt-5">
                Score Your First Outfit
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {history.map(entry => (
                <article
                  key={entry.id}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card"
                >
                  <div>
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-background">
                      {entry.imageThumb ? (
                        <img
                          src={entry.imageThumb}
                          alt={entry.analysis.headline}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                          No preview stored
                        </div>
                      )}
                      <span className="absolute top-3 right-3 rounded-full bg-card/95 px-3 py-1 font-serif text-base font-semibold text-foreground shadow-sm">
                        {entry.analysis.overallScore.toFixed(1)}
                        <span className="text-[10px] text-muted-foreground">/10</span>
                      </span>
                    </div>
                    <div className="p-4 space-y-1.5">
                      <p className="font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
                        {new Date(entry.createdAt).toLocaleDateString()} · {entry.occasion}
                      </p>
                      <h3 className="line-clamp-1 font-serif text-xl tracking-[-0.02em] text-foreground">
                        {entry.analysis.headline}
                      </h3>
                      <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                        {entry.analysis.summaryExplanation}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-border p-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleOpenHistoryEntry(entry)}
                      className="flex-1 text-xs"
                    >
                      Open Analysis
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Delete analysis"
                      onClick={async () => {
                        await actions.deleteFitScore(entry.id);
                        if (activeRecordId === entry.id) {
                          setActiveAnalysis(null);
                          setActiveRecordId(undefined);
                        }
                        toast.success("Analysis deleted");
                      }}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
