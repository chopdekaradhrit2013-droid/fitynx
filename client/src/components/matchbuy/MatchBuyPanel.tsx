import { EmptyState, Field, LinkButton, Thumb } from "@/components/site/studio-ui";
import { Button } from "@/components/ui/button";
import {
  api,
  type MatchBuyCategory,
  type MatchBuyProduct,
  type MatchBuyRecommendation,
  type MatchBuyRegionInfo,
} from "@/lib/api";
import { createFastThumbnail } from "@/lib/imaging";
import { useStore } from "@/lib/store";
import { OCCASIONS, VIBES, WEATHER } from "@/lib/stylist";
import { GARMENT_TYPES, type WardrobeItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  Globe,
  HelpCircle,
  Loader2,
  MapPin,
  PackageCheck,
  PackageX,
  Search,
  Shirt,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Truck,
  WandSparkles,
  XCircle,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

export const CATEGORY_OPTIONS: Array<{ value: MatchBuyCategory; label: string }> = [
  { value: "auto", label: "AI Auto-Detect Missing Piece" },
  { value: "tops", label: "Tops & Shirts" },
  { value: "bottoms", label: "Bottoms & Skirts" },
  { value: "jeans_trousers", label: "Jeans & Trousers" },
  { value: "shoes", label: "Shoes & Footwear" },
  { value: "jackets_outerwear", label: "Jackets & Outerwear" },
  { value: "bags", label: "Bags & Totes" },
  { value: "jewellery", label: "Jewellery" },
  { value: "watches", label: "Watches" },
  { value: "belts", label: "Belts" },
  { value: "accessories", label: "Other Accessories" },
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

export interface MatchBuyPanelProps {
  initialItemIds?: string[];
  initialOccasion?: string;
  initialVibe?: string;
  initialWeather?: string;
  initialCategory?: MatchBuyCategory;
}

export function MatchBuyPanel({
  initialItemIds,
  initialOccasion,
  initialVibe,
  initialWeather,
  initialCategory = "auto",
}: MatchBuyPanelProps) {
  const items = useStore(s => s.items);

  const [mode, setMode] = React.useState<"recommend" | "products">("recommend");
  const [selectedIds, setSelectedIds] = React.useState<string[]>(() => {
    if (initialItemIds && initialItemIds.length > 0) return initialItemIds;
    return items[0]?.id ? [items[0].id] : [];
  });

  // Sync if items load asynchronously or query params change
  React.useEffect(() => {
    if (initialItemIds && initialItemIds.length > 0) {
      const valid = initialItemIds.filter(id => items.some(i => i.id === id));
      if (valid.length > 0) setSelectedIds(valid);
    } else if (selectedIds.length === 0 && items.length > 0) {
      setSelectedIds([items[0].id]);
    }
  }, [initialItemIds, items]);

  // Mode 1: AI Style Recommendation state
  const [occasion, setOccasion] = React.useState(initialOccasion || "Everyday");
  const [vibe, setVibe] = React.useState(initialVibe || "polished");
  const [weather, setWeather] = React.useState(initialWeather || "mild");
  const [styleCategory, setStyleCategory] = React.useState<MatchBuyCategory>(initialCategory);
  const [recBusy, setRecBusy] = React.useState(false);
  const [recommendation, setRecommendation] = React.useState<MatchBuyRecommendation | null>(null);
  const [recUsedAi, setRecUsedAi] = React.useState(false);

  // Mode 2: AI Product Finder preferences & results
  const [maxBudget, setMaxBudget] = React.useState<number>(3500);
  const [minBudget, setMinBudget] = React.useState<string>("");
  const [country, setCountry] = React.useState<string>("IN");
  const [postalCode, setPostalCode] = React.useState<string>("");
  const [productCategory, setProductCategory] = React.useState<MatchBuyCategory>("auto");
  const [preferredBrands, setPreferredBrands] = React.useState<string>("");
  const [searchBusy, setSearchBusy] = React.useState(false);
  const [products, setProducts] = React.useState<MatchBuyProduct[] | null>(null);
  const [regionInfo, setRegionInfo] = React.useState<MatchBuyRegionInfo | null>(null);
  const [searchMeta, setSearchMeta] = React.useState<{
    totalDiscovered: number;
    filteredOutByBudgetCount: number;
    providersQueried: string[];
    usedAiRanking: boolean;
  } | null>(null);
  const [searchError, setSearchError] = React.useState<string | null>(null);

  const anchorItems = React.useMemo(
    () => items.filter(i => selectedIds.includes(i.id)),
    [items, selectedIds]
  );

  const toggleAnchor = (id: string) => {
    setSelectedIds(prev => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter(x => x !== id) : prev;
      }
      return [...prev.slice(-2), id]; // keep up to 3 anchor pieces for focused outfit completion
    });
  };

  const prepareAnchorsPayload = async (list: WardrobeItem[]) => {
    return Promise.all(
      list.map(async item => {
        let thumb: string | undefined;
        if (item.image && item.image.startsWith("data:image/")) {
          try {
            thumb = await createFastThumbnail(item.image, 360, 0.78);
          } catch {
            thumb = undefined;
          }
        }
        return {
          id: item.id,
          name: item.name,
          type: item.type,
          colorName: item.colorName,
          colorHex: item.colorHex,
          notes: item.notes,
          image: thumb,
        };
      })
    );
  };

  const handleGenerateRecommendation = async (): Promise<MatchBuyRecommendation | null> => {
    if (anchorItems.length === 0) {
      toast.error("Select at least one piece from your wardrobe first.");
      return null;
    }

    setRecBusy(true);
    setSearchError(null);
    try {
      const anchorPayload = await prepareAnchorsPayload(anchorItems);
      const wardrobePayload = items.map(i => ({
        id: i.id,
        name: i.name,
        type: i.type,
        colorName: i.colorName,
        colorHex: i.colorHex,
        notes: i.notes,
      }));

      const res = await api.matchbuy.recommend({
        anchorItems: anchorPayload,
        wardrobeItems: wardrobePayload,
        occasion,
        vibe,
        weather,
        preferredCategory: styleCategory,
      });

      setRecommendation(res.recommendation);
      setRecUsedAi(res.usedAi);
      setProductCategory(res.recommendation.category);
      if (res.recommendation.suggestedBudgetInr?.max) {
        setMaxBudget(res.recommendation.suggestedBudgetInr.max);
      }
      toast.success("MatchBuy identified your ideal missing piece.");
      return res.recommendation;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not generate style recommendation.";
      toast.error(msg);
      return null;
    } finally {
      setRecBusy(false);
    }
  };

  const handleFindProducts = async (overrideRec?: MatchBuyRecommendation) => {
    setMode("products");
    setSearchError(null);

    let activeRec = overrideRec || recommendation;
    if (!activeRec) {
      activeRec = await handleGenerateRecommendation();
      if (!activeRec) return;
    }

    if (!maxBudget || maxBudget <= 0) {
      setSearchError("Please enter a valid maximum budget in INR.");
      return;
    }
    const minVal = minBudget.trim() ? Number(minBudget) : undefined;
    if (minVal !== undefined && (Number.isNaN(minVal) || minVal < 0 || minVal > maxBudget)) {
      setSearchError("Minimum budget must be a valid number less than or equal to maximum budget.");
      return;
    }

    setSearchBusy(true);
    try {
      const brandsList = preferredBrands
        .split(",")
        .map(b => b.trim())
        .filter(Boolean);

      const res = await api.matchbuy.findProducts({
        recommendation: activeRec,
        anchorItems: anchorItems.map(i => ({
          id: i.id,
          name: i.name,
          type: i.type,
          colorName: i.colorName,
          colorHex: i.colorHex,
        })),
        preferences: {
          maxBudgetInr: maxBudget,
          minBudgetInr: minVal,
          country,
          postalCode: postalCode.trim() || undefined,
          category: productCategory,
          preferredBrands: brandsList,
        },
      });

      setProducts(res.results);
      setRegionInfo(res.region);
      setSearchMeta({
        totalDiscovered: res.totalDiscovered,
        filteredOutByBudgetCount: res.filteredOutByBudgetCount,
        providersQueried: res.providersQueried,
        usedAiRanking: res.usedAiRanking,
      });

      if (res.results.length === 0) {
        toast.info("No matching live products fit those exact constraints. Try adjusting budget or category.");
      } else {
        toast.success(`Found ${res.results.length} matching products ranked for outfit compatibility.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Product search failed.";
      setSearchError(msg);
      toast.error(msg);
    } finally {
      setSearchBusy(false);
    }
  };

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Shirt className="size-7" />}
        title="Add at least one piece first"
        text="MatchBuy analyses pieces in your wardrobe to identify what's missing and find real compatible items to buy."
        action={<LinkButton href="/app">Upload clothes to wardrobe</LinkButton>}
      />
    );
  }

  return (
    <div className="space-y-8">
      {/* Banner Header */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card p-6 md:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-[#F26A4B]">
              <ShoppingBag className="size-3.5" /> FITYNX MATCHBUY
            </p>
            <h2 className="mt-2 font-serif text-3xl tracking-[-0.04em] md:text-4xl">
              Your wardrobe has the look. <em className="not-italic text-[#F26A4B]">Let’s find what’s missing.</em>
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Select the piece(s) you want to style. MatchBuy identifies the single highest-impact missing garment or accessory, then finds and ranks real products matched to your palette, silhouette, and budget.
            </p>
          </div>

          {/* Primary 2-Mode Switcher */}
          <div className="inline-flex shrink-0 rounded-xl border border-border bg-background p-1">
            <button
              type="button"
              onClick={() => setMode("recommend")}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all duration-150",
                mode === "recommend"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Sparkles className="size-3.5 text-[#F26A4B]" />
              <span>AI Style Recommendation</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("products")}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all duration-150",
                mode === "products"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Search className="size-3.5" />
              <span>Find Actual Products</span>
            </button>
          </div>
        </div>

        {/* Anchor Pieces Picker */}
        <div className="mt-6 border-t border-border pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              1 · Select piece(s) to build around ({anchorItems.length} selected)
            </p>
            <span className="text-[11px] text-muted-foreground">Pick 1–3 pieces from your closet</span>
          </div>
          <div className="mt-3 flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-none">
            {items.map(item => {
              const active = selectedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleAnchor(item.id)}
                  className={cn(
                    "group flex shrink-0 items-center gap-2.5 rounded-xl border p-2 pr-3 transition-all duration-150 active:scale-95",
                    active
                      ? "border-primary bg-primary/10 ring-1 ring-primary shadow-xs"
                      : "border-border bg-background/70 hover:border-primary/40"
                  )}
                >
                  <Thumb item={item} className="size-11 border border-border/70" />
                  <div className="text-left">
                    <p className="max-w-[125px] truncate text-xs font-medium text-foreground">{item.name}</p>
                    <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <span
                        className="inline-block size-2 rounded-full border border-black/15"
                        style={{ backgroundColor: item.colorHex }}
                      />
                      <span>{item.colorName}</span>
                      <span>·</span>
                      <span>{GARMENT_TYPES[item.type].label}</span>
                    </p>
                  </div>
                  {active && <Check className="size-3.5 text-[#F26A4B]" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* MODE 1: AI STYLE RECOMMENDATION */}
      {mode === "recommend" && (
        <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr]">
          {/* Controls */}
          <div className="h-fit rounded-2xl border border-border bg-card p-5 md:p-7 space-y-5">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                Mode 1 · Outfit Gap Brief
              </p>
              <Sparkles className="size-4 text-[#F26A4B]" />
            </div>

            <Field label="Target Missing Category">
              <select
                value={styleCategory}
                onChange={e => setStyleCategory(e.target.value as MatchBuyCategory)}
                className="studio-input"
              >
                {CATEGORY_OPTIONS.map(c => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Occasion">
              <div className="flex flex-wrap gap-1.5">
                {OCCASIONS.map(o => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setOccasion(o)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-all active:scale-95",
                      occasion === o
                        ? "border-primary bg-primary text-primary-foreground font-medium"
                        : "border-border text-muted-foreground hover:bg-accent"
                    )}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </Field>

            <Field label="Style Preference">
              <div className="grid grid-cols-2 gap-2">
                {VIBES.map(v => (
                  <button
                    key={v.value}
                    type="button"
                    onClick={() => setVibe(v.value)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-xs transition-all active:scale-95",
                      vibe === v.value
                        ? "border-primary bg-primary text-primary-foreground font-medium"
                        : "border-border hover:bg-accent"
                    )}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </Field>

            <Field label="Weather">
              <div className="flex flex-wrap gap-1.5">
                {WEATHER.map(w => (
                  <button
                    key={w.value}
                    type="button"
                    onClick={() => setWeather(w.value)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-all active:scale-95",
                      weather === w.value
                        ? "border-primary bg-primary text-primary-foreground font-medium"
                        : "border-border text-muted-foreground hover:bg-accent"
                    )}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </Field>

            <Button
              type="button"
              onClick={handleGenerateRecommendation}
              disabled={recBusy}
              className="w-full"
            >
              {recBusy ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Analysing wardrobe & silhouette…
                </>
              ) : (
                <>
                  <WandSparkles className="size-4" /> Get AI Style Recommendation
                </>
              )}
            </Button>
            <p className="text-[11px] leading-5 text-muted-foreground">
              Mode 1 runs purely on AI styling logic — no live shopping search is triggered until you switch to Find Actual Products.
            </p>
          </div>

          {/* Recommendation Result Card */}
          <div className="min-h-[420px]">
            {recBusy ? (
              <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-border bg-card p-8 text-center">
                <Loader2 className="size-8 animate-spin text-[#F26A4B]" />
                <p className="mt-4 font-serif text-2xl">Evaluating palette, cut & wardrobe gaps…</p>
                <p className="mt-2 max-w-sm text-xs text-muted-foreground">
                  Inspecting your selected pieces against everything else in your closet.
                </p>
              </div>
            ) : !recommendation ? (
              <div className="flex h-full min-h-[420px] flex-col justify-between rounded-2xl bg-primary p-6 text-primary-foreground md:p-8">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary-foreground/60">
                    Your perfect match
                  </p>
                  <h3 className="mt-5 max-w-md font-serif text-4xl leading-tight tracking-[-0.04em]">
                    Find the single piece that unlocks this outfit.
                  </h3>
                  <p className="mt-4 max-w-md text-sm leading-7 text-primary-foreground/75">
                    Click <strong>Get AI Style Recommendation</strong> and MatchBuy will diagnose what your closet is missing — from wide-leg trousers and leather jackets to bags, shoes, belts, watches, or jewellery.
                  </p>
                </div>
                <div className="border-t border-primary-foreground/20 pt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-primary-foreground/65">
                  Checking across {items.length} wardrobe pieces to avoid duplicates
                </div>
              </div>
            ) : (
              <article className="rounded-2xl border border-border bg-card p-6 md:p-8 space-y-6 animate-in fade-in duration-300">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
                      Your perfect match · {recommendation.categoryLabel}
                    </p>
                    <h3 className="mt-2 font-serif text-2xl tracking-[-0.03em] md:text-3xl">
                      {recommendation.summary}
                    </h3>
                  </div>
                  <span className="rounded-full border border-border bg-background px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    {recUsedAi ? "Gemini Vision + Stylist" : "Style Engine"}
                  </span>
                </div>

                <p className="rounded-xl border border-border/70 bg-background/60 px-4 py-3 text-xs leading-5 text-muted-foreground">
                  <strong className="text-foreground">Why it’s missing:</strong> {recommendation.gapReason}
                </p>

                {/* Structured Attributes Grid */}
                <dl className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-border bg-background/50 p-3.5">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                      Recommended Colour
                    </dt>
                    <dd className="mt-2 flex items-center gap-2 text-sm font-medium text-foreground">
                      <span
                        className="inline-block size-4 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: recommendation.recommendedColorHex }}
                      />
                      <span>{recommendation.recommendedColor}</span>
                    </dd>
                  </div>
                  <div className="rounded-xl border border-border bg-background/50 p-3.5">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                      Product Category
                    </dt>
                    <dd className="mt-2 text-sm font-medium text-foreground">{recommendation.categoryLabel}</dd>
                  </div>
                  <div className="rounded-xl border border-border bg-background/50 p-3.5">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                      Fit &amp; Silhouette
                    </dt>
                    <dd className="mt-2 text-xs leading-5 text-foreground/90">{recommendation.fit}</dd>
                  </div>
                  <div className="rounded-xl border border-border bg-background/50 p-3.5">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                      Fabric &amp; Material
                    </dt>
                    <dd className="mt-2 text-xs leading-5 text-foreground/90">{recommendation.fabric}</dd>
                  </div>
                </dl>

                {/* Design Details */}
                <div>
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                    Design Details to Look For
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {recommendation.designDetails.map((detail, idx) => (
                      <li
                        key={idx}
                        className="rounded-full border border-border bg-background px-3 py-1 text-xs text-foreground"
                      >
                        {detail}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Why It Complements & Styling Suggestions */}
                <div className="grid gap-5 border-t border-border pt-5 sm:grid-cols-2">
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                      Why This Complements the Outfit
                    </p>
                    <p className="mt-2 text-xs leading-6 text-foreground/85">{recommendation.whyComplements}</p>
                  </div>
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                      Styling Suggestions
                    </p>
                    <ul className="mt-2 space-y-1.5 text-xs leading-5 text-foreground/85">
                      {recommendation.stylingSuggestions.map((tip, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#F26A4B]" />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[11px] text-muted-foreground">{recommendation.avoidDuplicatesNote}</p>
                  <Button type="button" onClick={() => handleFindProducts(recommendation)} className="shrink-0">
                    <Search className="size-4" /> Find Actual Products
                  </Button>
                </div>
              </article>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: AI PRODUCT FINDER */}
      {mode === "products" && (
        <div className="space-y-6">
          {/* Shopping Preferences Bar */}
          <div className="rounded-2xl border border-border bg-card p-5 md:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  Mode 2 · Shopping Preferences &amp; Regional Availability
                </p>
                {recommendation && (
                  <p className="mt-1 text-sm font-medium text-foreground">
                    Searching for: <span className="text-[#F26A4B]">{recommendation.summary}</span>
                  </p>
                )}
              </div>
              <SlidersHorizontal className="size-4 text-muted-foreground" />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label={`Maximum Budget: ₹${maxBudget.toLocaleString("en-IN")}`}>
                <div className="space-y-2">
                  <input
                    type="range"
                    min={500}
                    max={20000}
                    step={250}
                    value={Math.min(20000, maxBudget)}
                    onChange={e => setMaxBudget(Number(e.target.value))}
                    className="w-full accent-[#F26A4B] cursor-pointer"
                  />
                  <input
                    type="number"
                    min={100}
                    max={100000}
                    value={maxBudget}
                    onChange={e => setMaxBudget(Math.max(0, Number(e.target.value)))}
                    className="studio-input text-xs"
                    placeholder="Max INR e.g. 3500"
                  />
                </div>
              </Field>

              <Field label="Minimum Budget (INR, optional)">
                <input
                  type="number"
                  min={0}
                  value={minBudget}
                  onChange={e => setMinBudget(e.target.value)}
                  placeholder="Optional e.g. 800"
                  className="studio-input text-xs"
                />
              </Field>

              <Field label="Preferred Product Category">
                <select
                  value={productCategory}
                  onChange={e => setProductCategory(e.target.value as MatchBuyCategory)}
                  className="studio-input text-xs"
                >
                  {CATEGORY_OPTIONS.map(c => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Shopping Country / Region">
                <select
                  value={country}
                  onChange={e => setCountry(e.target.value)}
                  className="studio-input text-xs"
                >
                  {COUNTRY_OPTIONS.map(c => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="PIN Code / Postal Code" hint="Verified for regional delivery checks">
                <div className="relative">
                  <MapPin className="absolute left-3 top-2.5 size-3.5 text-muted-foreground" />
                  <input
                    type="text"
                    value={postalCode}
                    onChange={e => setPostalCode(e.target.value)}
                    placeholder={country === "IN" ? "e.g. 400001" : "Postal / ZIP code"}
                    maxLength={12}
                    className="studio-input pl-8 text-xs"
                  />
                </div>
              </Field>

              <Field label="Preferred Brands (optional)" hint="Comma-separated e.g. Snitch, Zouk, Levi's">
                <input
                  type="text"
                  value={preferredBrands}
                  onChange={e => setPreferredBrands(e.target.value)}
                  placeholder="e.g. Snitch, Rare Rabbit, Comet"
                  className="studio-input text-xs"
                />
              </Field>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <Globe className="size-3.5 text-[#F26A4B]" />
                <span>Real retailer catalogs only — prices, stock &amp; URLs are verified live and never fabricated.</span>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setMode("recommend")} disabled={searchBusy}>
                  Edit Style Brief
                </Button>
                <Button type="button" onClick={() => handleFindProducts()} disabled={searchBusy || recBusy}>
                  {searchBusy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Searching retailers…
                    </>
                  ) : (
                    <>
                      <Search className="size-4" /> Find Matching Products
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>

          {/* Regional Delivery Verification Status Banner */}
          {regionInfo && (
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs",
                regionInfo.postalValid === false || regionInfo.postalServiceable === false
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : regionInfo.postalServiceable === true
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-border bg-card text-muted-foreground"
              )}
            >
              <div className="flex items-center gap-2">
                <Truck className="size-4 shrink-0" />
                <span>{regionInfo.note}</span>
              </div>
              {searchMeta && (
                <span className="font-mono text-[10px] uppercase tracking-wider opacity-80">
                  Checked {searchMeta.providersQueried.length} retailers · {searchMeta.totalDiscovered} raw items ·{" "}
                  {searchMeta.filteredOutByBudgetCount} over/under budget
                </span>
              )}
            </div>
          )}

          {/* Error Banner */}
          {searchError && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span>{searchError}</span>
            </div>
          )}

          {/* Loading Skeletons */}
          {searchBusy ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5].map(n => (
                <div
                  key={n}
                  className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card p-4 animate-pulse space-y-4"
                >
                  <div className="aspect-[4/5] w-full rounded-xl bg-muted/50" />
                  <div className="h-3 w-1/3 rounded bg-muted/60" />
                  <div className="h-4 w-4/5 rounded bg-muted/70" />
                  <div className="h-4 w-1/2 rounded bg-muted/60" />
                  <div className="h-9 w-full rounded-lg bg-muted/50" />
                </div>
              ))}
            </div>
          ) : products === null ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center">
              <ShoppingBag className="mx-auto size-8 text-muted-foreground/70" />
              <h3 className="mt-3 font-serif text-2xl">Ready to search live retailers</h3>
              <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-muted-foreground">
                Set your budget, shopping region, and optional PIN code above, then click <strong>Find Matching Products</strong> to discover and rank ~5 real purchasable items.
              </p>
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-10 text-center">
              <Search className="mx-auto size-8 text-muted-foreground/70" />
              <h3 className="mt-3 font-serif text-2xl">No matching real products found</h3>
              <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-muted-foreground">
                No verified catalog items matched your current query within ₹{maxBudget.toLocaleString("en-IN")}
                {preferredBrands ? ` for "${preferredBrands}"` : ""}. Try raising your maximum budget, clearing brand filters, or changing category.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map(product => (
                <ProductResultCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ProductResultCard({ product }: { product: MatchBuyProduct }) {
  const [imgFailed, setImgFailed] = React.useState(false);

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      {/* Product Image + Match Score */}
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-white dark:bg-zinc-900">
        {!imgFailed && product.image ? (
          <img
            src={product.image}
            alt={product.title}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="size-full object-contain p-3 transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
            Image unavailable
          </div>
        )}

        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-zinc-900/90 px-2.5 py-1 font-mono text-[10px] font-semibold text-white shadow-xs">
            <Sparkles className="size-3 text-[#F26A4B]" />
            {product.compatibilityScore}% Match
          </span>
          {product.discountPercent && product.discountPercent > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F26A4B] px-2.5 py-1 font-mono text-[10px] font-semibold text-white shadow-xs">
              <Tag className="size-2.5" />
              {product.discountPercent}% OFF
            </span>
          ) : null}
        </div>
      </div>

      {/* Product Body */}
      <div className="flex flex-1 flex-col p-4 md:p-5">
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.14em] text-muted-foreground">
          <span className="truncate">{product.retailer}</span>
          {product.brand && product.brand !== product.retailer && (
            <span className="truncate text-foreground/75">{product.brand}</span>
          )}
        </div>

        <h3 className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug text-foreground">
          {product.title}
        </h3>

        {/* Price Line */}
        <div className="mt-3 flex items-baseline gap-2">
          <span className="font-serif text-xl font-semibold tracking-tight text-foreground">
            {formatPrice(product.currentPrice, product.currency)}
          </span>
          {product.originalPrice && product.originalPrice > product.currentPrice && (
            <span className="text-xs text-muted-foreground line-through">
              {formatPrice(product.originalPrice, product.currency)}
            </span>
          )}
          {product.currency !== "INR" && (
            <span className="text-[11px] text-muted-foreground">
              (~₹{product.priceInr.toLocaleString("en-IN")})
            </span>
          )}
        </div>

        {/* Independent Stock & Regional Delivery Badges */}
        <div className="mt-3 space-y-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            {product.stockStatus === "in_stock" ? (
              <PackageCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : product.stockStatus === "out_of_stock" ? (
              <PackageX className="size-3.5 shrink-0 text-destructive" />
            ) : (
              <HelpCircle className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <span
              className={cn(
                product.stockStatus === "in_stock"
                  ? "text-emerald-700 dark:text-emerald-300 font-medium"
                  : product.stockStatus === "out_of_stock"
                    ? "text-destructive font-medium"
                    : "text-muted-foreground"
              )}
            >
              {product.stockLabel}
            </span>
          </div>

          <div className="flex items-start gap-1.5">
            {product.deliveryStatus === "delivery_available" ? (
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : product.deliveryStatus === "delivery_unavailable" ? (
              <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
            ) : (
              <Truck className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <span
              className={cn(
                "leading-4",
                product.deliveryStatus === "delivery_available"
                  ? "text-emerald-700 dark:text-emerald-300"
                  : product.deliveryStatus === "delivery_unavailable"
                    ? "text-destructive"
                    : "text-muted-foreground"
              )}
            >
              {product.deliveryLabel}
            </span>
          </div>
        </div>

        {/* AI Compatibility Explanation */}
        <p className="mt-3 rounded-xl border border-border/70 bg-background/60 p-2.5 text-xs leading-5 text-muted-foreground">
          {product.aiReason}
        </p>

        {/* Retailer Link CTA */}
        <div className="mt-auto pt-4">
          <a
            href={product.productUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            <span>Open at {product.retailer}</span>
            <ExternalLink className="size-3.5" />
          </a>
        </div>
      </div>
    </article>
  );
}
