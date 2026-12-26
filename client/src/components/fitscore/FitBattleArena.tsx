import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { downloadFitBattleCardPng } from "@/lib/shareCard";
import type { FitBattleResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  Camera,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RotateCcw,
  Scale,
  Share2,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Upload,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { processSelectedOutfitFile } from "./FitScoreUploadCard";

interface BattleSlot {
  id: string;
  label: string;
  image: string | null;
}

const DEFAULT_SLOTS: BattleSlot[] = [
  { id: "slot_a", label: "Outfit A", image: null },
  { id: "slot_b", label: "Outfit B", image: null },
];

export function FitBattleArena() {
  const [slots, setSlots] = React.useState<BattleSlot[]>(DEFAULT_SLOTS);
  const [occasion, setOccasion] = React.useState("Date Night / Dinner");
  const [stylePreference, setStylePreference] = React.useState("Open / Balanced");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<FitBattleResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pollUrl, setPollUrl] = React.useState<string | null>(null);
  const [pollBusy, setPollBusy] = React.useState(false);
  const [cardBusy, setCardBusy] = React.useState(false);

  const handleCreatePoll = async () => {
    if (!result) return;
    setPollBusy(true);
    try {
      const res = await api.fitscore.createShare({
        kind: "battle",
        occasion,
        stylePreference,
        battle: {
          verdictHeadline: result.verdictHeadline,
          detailedComparison: result.detailedComparison,
          outcome: result.outcome,
          winnerLabel: result.winnerLabel,
          outfits: readySlots.map(s => {
            const metric = result.outfits.find(o => o.label === s.label);
            return {
              label: s.label,
              imageThumb: s.image && s.image.length < 400_000 ? s.image : "",
              overallScore: metric?.overallScore ?? 7.5,
              aestheticTag: metric?.aestheticTag ?? "Styled look",
              standoutStrength: metric?.standoutStrength ?? "",
            };
          }),
        },
      });
      const url = `${window.location.origin}/share/${res.share.id}`;
      setPollUrl(url);
      await navigator.clipboard?.writeText(url).catch(() => {});
      toast.success("Friend Fit Battle poll link created & copied!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create poll link.");
    } finally {
      setPollBusy(false);
    }
  };

  const handleDownloadBattleCard = async () => {
    if (!result) return;
    setCardBusy(true);
    try {
      await downloadFitBattleCardPng(
        result,
        readySlots.map(s => ({ label: s.label, image: s.image! }))
      );
      toast.success("Fit Battle Card downloaded!");
    } catch {
      toast.error("Could not generate PNG card.");
    } finally {
      setCardBusy(false);
    }
  };

  const handleFileForSlot = async (slotId: string, file?: File) => {
    if (!file) return;
    try {
      const { full } = await processSelectedOutfitFile(file);
      setSlots(prev => prev.map(s => (s.id === slotId ? { ...s, image: full } : s)));
      setResult(null);
      setError(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load image");
    }
  };

  const addSlot = () => {
    if (slots.length >= 4) return;
    const letter = String.fromCharCode(65 + slots.length);
    setSlots(prev => [...prev, { id: `slot_${letter.toLowerCase()}_${Date.now()}`, label: `Outfit ${letter}`, image: null }]);
    setResult(null);
  };

  const removeSlot = (slotId: string) => {
    if (slots.length <= 2) return;
    setSlots(prev =>
      prev
        .filter(s => s.id !== slotId)
        .map((s, idx) => ({ ...s, label: `Outfit ${String.fromCharCode(65 + idx)}` }))
    );
    setResult(null);
  };

  const readySlots = slots.filter(s => !!s.image);

  const startBattle = async () => {
    if (readySlots.length < 2) {
      toast.error("Please upload at least two outfit photos to compare.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.fitscore.battle({
        images: readySlots.map(s => ({ label: s.label, image: s.image! })),
        occasion,
        stylePreference,
      });
      setResult(res.battle);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Fit Battle comparison failed.";
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Intro & Controls */}
      <div className="rounded-2xl border border-border bg-card p-6 md:p-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
              <Swords className="size-3.5" />
              Fit Battle · Head-to-Head Critique
            </p>
            <h2 className="mt-2 font-serif text-3xl tracking-[-0.04em]">
              Compare 2 to 4 outfits side by side.
            </h2>
            <p className="mt-2 max-w-xl text-xs leading-5 text-muted-foreground">
              Stuck deciding between looks? Upload your contender photos. FitScore evaluates colour harmony, proportions, accessories, and occasion fit — and openly calls a tie when both are equally strong.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {slots.length < 4 && (
              <Button type="button" variant="outline" size="sm" onClick={addSlot} className="gap-1.5 text-xs">
                <Plus className="size-3.5" /> Add Outfit {String.fromCharCode(65 + slots.length)}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSlots(DEFAULT_SLOTS);
                setResult(null);
                setError(null);
              }}
              className="gap-1.5 text-xs text-muted-foreground"
            >
              <RotateCcw className="size-3.5" /> Reset
            </Button>
          </div>
        </div>

        {/* Context Row */}
        <div className="mt-6 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              Occasion
            </span>
            <input
              type="text"
              value={occasion}
              onChange={e => setOccasion(e.target.value)}
              placeholder="e.g. Date night, Office presentation, Weekend brunch"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              Style Vibe Preference
            </span>
            <input
              type="text"
              value={stylePreference}
              onChange={e => setStylePreference(e.target.value)}
              placeholder="e.g. Minimal editorial, Streetwear, Polished classic"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none"
            />
          </label>
        </div>
      </div>

      {/* Upload Grid */}
      <div className={cn("grid gap-5", slots.length === 2 ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-4")}>
        {slots.map(slot => {
          const outcomeEntry = result?.outfits.find(o => o.label === slot.label);
          const isWinner = result?.outcome === "winner" && result.winnerLabel === slot.label;

          return (
            <div
              key={slot.id}
              className={cn(
                "flex flex-col rounded-2xl border bg-card p-4 transition-all",
                isWinner ? "border-[#F26A4B] ring-2 ring-[#F26A4B]/30 shadow-lg" : "border-border"
              )}
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground">
                  {slot.label}
                </span>
                <div className="flex items-center gap-1.5">
                  {isWinner && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F26A4B] px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-white">
                      <Trophy className="size-3" /> Winner
                    </span>
                  )}
                  {slots.length > 2 && !busy && (
                    <button
                      type="button"
                      onClick={() => removeSlot(slot.id)}
                      className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Remove ${slot.label}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {slot.image ? (
                <div className="space-y-3">
                  <div className="aspect-[3/4] w-full overflow-hidden rounded-xl border border-border bg-background">
                    <img src={slot.image} alt={slot.label} className="h-full w-full object-cover" />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[11px] text-muted-foreground hover:text-foreground">
                      <Upload className="size-3" /> Replace
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={e => {
                          void handleFileForSlot(slot.id, e.target.files?.[0]);
                          if (e.target) e.target.value = "";
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setSlots(prev => prev.map(s => (s.id === slot.id ? { ...s, image: null } : s)));
                        setResult(null);
                      }}
                      className="text-[11px] text-destructive hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex aspect-[3/4] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/50 p-4 text-center">
                  <p className="font-serif text-lg">Add {slot.label}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">Upload or capture outfit look</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90">
                      <Upload className="size-3.5" /> Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={e => {
                          void handleFileForSlot(slot.id, e.target.files?.[0]);
                          if (e.target) e.target.value = "";
                        }}
                      />
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-accent">
                      <Camera className="size-3.5" /> Camera
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={e => {
                          void handleFileForSlot(slot.id, e.target.files?.[0]);
                          if (e.target) e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Side-by-side Scores */}
              {outcomeEntry && (
                <div className="mt-4 space-y-3 border-t border-border pt-4">
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      {outcomeEntry.aestheticTag}
                    </span>
                    <span className="font-serif text-3xl tracking-tight text-foreground">
                      {outcomeEntry.overallScore.toFixed(1)}
                      <span className="text-sm text-muted-foreground">/10</span>
                    </span>
                  </div>

                  <div className="space-y-1.5 text-[11px]">
                    {[
                      { label: "Colour", val: outcomeEntry.colourScore },
                      { label: "Proportions", val: outcomeEntry.proportionScore },
                      { label: "Accessories", val: outcomeEntry.accessoryScore },
                      { label: "Occasion fit", val: outcomeEntry.occasionScore },
                    ].map(row => (
                      <div key={row.label} className="space-y-0.5">
                        <div className="flex justify-between text-muted-foreground">
                          <span>{row.label}</span>
                          <span className="font-mono text-foreground">{row.val.toFixed(1)}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-accent">
                          <div
                            className="h-full rounded-full bg-[#F26A4B]"
                            style={{ width: `${Math.min(100, row.val * 10)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl bg-accent/40 p-2.5 text-[11px] leading-4 text-muted-foreground">
                    <p className="font-medium text-foreground">Strength: {outcomeEntry.standoutStrength}</p>
                    <p className="mt-1">Quick tweak: {outcomeEntry.quickTweak}</p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* CTA */}
      <div className="flex justify-center">
        <Button
          type="button"
          size="lg"
          disabled={readySlots.length < 2 || busy}
          onClick={startBattle}
          className="min-w-[240px] gap-2"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {busy ? "Comparing outfits side by side..." : `Compare ${readySlots.length} Outfits`}
        </Button>
      </div>

      {error && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-center text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Verdict Summary */}
      {result && (
        <div className="rounded-2xl border border-border bg-card p-6 md:p-8 space-y-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
                {result.outcome === "tie" ? <Scale className="size-3.5" /> : <Trophy className="size-3.5" />}
                {result.outcome === "tie" ? "Honest Tie · Equally Strong" : `Overall Winner · ${result.winnerLabel}`}
              </p>
              <h3 className="mt-2 font-serif text-3xl tracking-[-0.03em]">{result.verdictHeadline}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cardBusy}
                onClick={handleDownloadBattleCard}
                className="gap-1.5 text-xs"
              >
                <Download className="size-3.5" />
                {cardBusy ? "Exporting..." : "Download Battle Card"}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={pollBusy}
                onClick={handleCreatePoll}
                className="gap-1.5 text-xs"
              >
                <Share2 className="size-3.5" />
                {pollBusy ? "Creating Poll..." : "Create Friend Poll Link"}
              </Button>
            </div>
          </div>

          {pollUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F26A4B]/30 bg-[#F26A4B]/5 px-4 py-2.5 text-xs">
              <span className="truncate font-mono text-[11px] text-foreground">{pollUrl}</span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(pollUrl);
                    toast.success("Poll link copied!");
                  }}
                  className="inline-flex items-center gap-1 font-medium text-[#F26A4B] hover:underline"
                >
                  <Check className="size-3" /> Copy Poll Link
                </button>
                <a href={pollUrl} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground">
                  Open Poll ↗
                </a>
              </div>
            </div>
          )}

          <p className="text-sm leading-7 text-muted-foreground">{result.detailedComparison}</p>

          {result.tieNote && (
            <div className="rounded-xl border border-[#F26A4B]/30 bg-[#F26A4B]/5 p-4 text-xs leading-5 text-foreground">
              <strong className="font-medium">Why it’s a tie:</strong> {result.tieNote}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { k: "Best Overall", v: result.categoryWinners.bestOverall },
              { k: "Colour Coordination", v: result.categoryWinners.bestColourCoordination },
              { k: "Proportions", v: result.categoryWinners.bestProportions },
              { k: "Accessories", v: result.categoryWinners.bestAccessories },
              { k: "Occasion Fit", v: result.categoryWinners.bestOccasionSuitability },
            ].map(item => (
              <div key={item.k} className="rounded-xl border border-border bg-background/60 p-3.5">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">{item.k}</p>
                <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <CheckCircle2 className="size-3.5 shrink-0 text-[#F26A4B]" />
                  {item.v}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
