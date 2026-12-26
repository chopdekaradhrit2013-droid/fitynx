import { EmptyState, LinkButton, PageHeader, Thumb } from "@/components/site/studio-ui";
import { Button } from "@/components/ui/button";
import { actions, useStore } from "@/lib/store";
import { GARMENT_TYPES, GROUP_LABELS, type Group, type WardrobeItem } from "@/lib/types";
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Layers,
  Plus,
  ShoppingBag,
  TrendingDown,
} from "lucide-react";
import * as React from "react";
import { Link } from "wouter";
import { toast } from "sonner";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export default function AnalyticsPage() {
  const items = useStore(s => s.items);
  const looks = useStore(s => s.looks);
  const plan = useStore(s => s.plan);
  const fitscores = useStore(s => s.fitscores);

  const [editingPriceId, setEditingPriceId] = React.useState<string | null>(null);
  const [priceDraft, setPriceDraft] = React.useState<string>("");

  const stats = React.useMemo(() => {
    const now = Date.now();
    const totalPieces = items.length;
    const totalWears = items.reduce((sum, i) => sum + (i.wearCount || 0), 0);
    const pricedItems = items.filter(i => typeof i.price === "number" && i.price > 0);
    const totalValue = pricedItems.reduce((sum, i) => sum + (i.price || 0), 0);

    const cpwList = pricedItems
      .map(item => {
        const wears = Math.max(1, item.wearCount || 0);
        return {
          item,
          wears: item.wearCount || 0,
          cpw: (item.price || 0) / wears,
        };
      })
      .sort((a, b) => a.cpw - b.cpw);

    const avgCpw =
      cpwList.length > 0
        ? cpwList.reduce((acc, row) => acc + row.cpw, 0) / cpwList.length
        : null;

    const mostWorn = [...items].sort((a, b) => (b.wearCount || 0) - (a.wearCount || 0))[0] || null;

    const forgotten = items.filter(i => {
      const wears = i.wearCount || 0;
      if (wears === 0) return true;
      if (i.lastWorn && now - i.lastWorn > THIRTY_DAYS_MS) return true;
      return false;
    });

    // Category breakdown
    const groupCounts: Record<Group, number> = {
      top: 0,
      bottom: 0,
      outerwear: 0,
      dress: 0,
      shoes: 0,
      accessory: 0,
    };
    for (const item of items) {
      const g = GARMENT_TYPES[item.type]?.group;
      if (g) groupCounts[g]++;
    }

    // Color frequency
    const colorMap = new Map<string, { name: string; hex: string; count: number }>();
    for (const item of items) {
      const key = item.colorName.toLowerCase();
      const prev = colorMap.get(key);
      if (prev) prev.count++;
      else colorMap.set(key, { name: item.colorName, hex: item.colorHex, count: 1 });
    }
    const topColors = Array.from(colorMap.values()).sort((a, b) => b.count - a.count).slice(0, 8);

    // Smart closet gap detection
    const gaps: Array<{ title: string; detail: string; ctaHref: string; ctaLabel: string }> = [];
    if (groupCounts.top > 0 && groupCounts.bottom === 0 && groupCounts.dress === 0) {
      gaps.push({
        title: "Missing Bottom Anchors",
        detail: `You have ${groupCounts.top} tops but no bottoms logged yet. Adding neutral trousers or denim multiplies your outfit combinations.`,
        ctaHref: "/app/matchbuy",
        ctaLabel: "Find bottoms in MatchBuy",
      });
    }
    if (totalPieces >= 3 && groupCounts.shoes === 0) {
      gaps.push({
        title: "No Footwear Catalogued",
        detail: "Upload sneakers, loafers, or boots so Stylist and FitScore AI can pair full head-to-toe outfits from your closet.",
        ctaHref: "/app",
        ctaLabel: "Add Shoes to Wardrobe",
      });
    }
    if (groupCounts.top >= 4 && groupCounts.outerwear === 0) {
      gaps.push({
        title: "Zero Layering Pieces",
        detail: "Adding even one lightweight jacket or blazer instantly elevates simple T-shirt & trouser combinations.",
        ctaHref: "/app/matchbuy",
        ctaLabel: "Explore Outerwear",
      });
    }

    return {
      totalPieces,
      totalWears,
      pricedCount: pricedItems.length,
      totalValue,
      avgCpw,
      cpwList,
      mostWorn,
      forgotten,
      groupCounts,
      topColors,
      gaps,
    };
  }, [items]);

  const handleSavePrice = (item: WardrobeItem) => {
    const val = parseFloat(priceDraft);
    if (Number.isNaN(val) || val < 0) {
      toast.error("Please enter a valid price.");
      return;
    }
    void actions.updateItem(item.id, { price: val });
    setEditingPriceId(null);
    setPriceDraft("");
    toast.success(`Updated price for ${item.name}`);
  };

  if (items.length === 0) {
    return (
      <div className="space-y-10">
        <PageHeader
          eyebrow="Closet Intelligence"
          title="Wardrobe Analytics."
          text="Track cost-per-wear, forgotten pieces, colour distribution, and structural wardrobe gaps."
        />
        <EmptyState
          icon={<BarChart3 className="size-7" />}
          title="No wardrobe data to analyse yet"
          text="Upload clothing pieces to unlock cost-per-wear tracking, colour palette analytics, and forgotten-garment reminders."
          action={<LinkButton href="/app">Upload clothes to wardrobe</LinkButton>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Closet Intelligence"
        title="Wardrobe Analytics."
        text="See which pieces deliver the best value per wear, surface forgotten clothes, and spot missing wardrobe anchors."
      />

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Closet Inventory
          </p>
          <p className="mt-2 font-serif text-4xl tracking-tight">{stats.totalPieces}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {looks.filter(l => l.saved).length} saved looks · {plan.length} planned · {fitscores.length} FitScores
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Total Wears Logged
          </p>
          <p className="mt-2 font-serif text-4xl tracking-tight">{stats.totalWears}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {stats.mostWorn && (stats.mostWorn.wearCount || 0) > 0
              ? `Most worn: ${stats.mostWorn.name} (${stats.mostWorn.wearCount}×)`
              : "Log wears from Calendar or below"}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Avg Cost-Per-Wear
          </p>
          <p className="mt-2 font-serif text-4xl tracking-tight text-[#F26A4B]">
            {stats.avgCpw !== null ? `₹${Math.round(stats.avgCpw).toLocaleString("en-IN")}` : "—"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {stats.pricedCount > 0
              ? `Across ${stats.pricedCount} priced piece${stats.pricedCount === 1 ? "" : "s"} (₹${stats.totalValue.toLocaleString("en-IN")})`
              : "Add prices to items below to track value"}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Unworn / Forgotten
          </p>
          <p className="mt-2 font-serif text-4xl tracking-tight">{stats.forgotten.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            0 wears or untouched in 30+ days
          </p>
        </div>
      </div>

      {/* Category Balance + Dominant Palette */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-6 space-y-5">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F26A4B]">
              Closet Balance
            </p>
            <h2 className="mt-1 font-serif text-2xl tracking-[-0.02em]">Category Distribution</h2>
          </div>
          <div className="space-y-3">
            {(Object.keys(GROUP_LABELS) as Group[]).map(g => {
              const count = stats.groupCounts[g];
              const pct = stats.totalPieces > 0 ? Math.round((count / stats.totalPieces) * 100) : 0;
              return (
                <div key={g} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-foreground">{GROUP_LABELS[g]}</span>
                    <span className="font-mono text-muted-foreground">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-accent">
                    <div
                      className="h-full rounded-full bg-[#F26A4B] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-6 space-y-5">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F26A4B]">
              Palette DNA
            </p>
            <h2 className="mt-1 font-serif text-2xl tracking-[-0.02em]">Top Wardrobe Colours</h2>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {stats.topColors.map(c => (
              <div
                key={c.name}
                className="flex items-center gap-2.5 rounded-xl border border-border bg-background/70 px-3 py-2 text-xs"
              >
                <span
                  className="size-4 rounded-full border border-border"
                  style={{ backgroundColor: c.hex }}
                />
                <span className="font-medium text-foreground">{c.name}</span>
                <span className="font-mono text-[10px] text-muted-foreground">{c.count}</span>
              </div>
            ))}
          </div>

          {stats.gaps.length > 0 && (
            <div className="space-y-2.5 border-t border-border pt-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                Detected Closet Gaps
              </p>
              {stats.gaps.map(gap => (
                <div key={gap.title} className="rounded-xl border border-[#F26A4B]/30 bg-[#F26A4B]/5 p-3.5 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-foreground">
                    <AlertTriangle className="size-3.5 text-[#F26A4B]" />
                    {gap.title}
                  </p>
                  <p className="mt-1 text-muted-foreground leading-5">{gap.detail}</p>
                  <Link
                    href={gap.ctaHref}
                    className="mt-2 inline-flex items-center gap-1 font-medium text-[#F26A4B] hover:underline"
                  >
                    <ShoppingBag className="size-3" /> {gap.ctaLabel} →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Cost-Per-Wear Leaderboard */}
      <section className="rounded-2xl border border-border bg-card p-6 md:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F26A4B]">
              Value Breakdown
            </p>
            <h2 className="mt-1 font-serif text-2xl tracking-[-0.02em]">Cost-Per-Wear &amp; Usage Log</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Track wears or set prices inline to calculate real cost-per-wear.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {items.map(item => {
            const wears = item.wearCount || 0;
            const hasPrice = typeof item.price === "number" && item.price > 0;
            const cpw = hasPrice ? Math.round((item.price || 0) / Math.max(1, wears)) : null;

            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 p-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Thumb item={item} className="size-14 shrink-0 border border-border" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {GARMENT_TYPES[item.type]?.label} · {wears} {wears === 1 ? "wear" : "wears"}
                      {cpw !== null && (
                        <span className="ml-2 font-mono font-semibold text-[#F26A4B]">
                          · ₹{cpw.toLocaleString("en-IN")}/wear
                        </span>
                      )}
                    </p>
                    {editingPriceId === item.id ? (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          placeholder="Price ₹"
                          value={priceDraft}
                          onChange={e => setPriceDraft(e.target.value)}
                          className="w-24 rounded-md border border-border bg-card px-2 py-0.5 text-xs"
                        />
                        <Button type="button" size="sm" className="h-6 px-2 text-[11px]" onClick={() => handleSavePrice(item)}>
                          Save
                        </Button>
                        <button
                          type="button"
                          onClick={() => setEditingPriceId(null)}
                          className="text-[11px] text-muted-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPriceId(item.id);
                          setPriceDraft(hasPrice ? String(item.price) : "");
                        }}
                        className="mt-0.5 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                      >
                        {hasPrice ? `Paid ₹${item.price!.toLocaleString("en-IN")} (edit)` : "+ Set purchase price"}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void actions.logItemsWorn([item.id]);
                      toast.success(`Logged +1 wear for ${item.name}`);
                    }}
                    className="h-8 gap-1 text-xs"
                  >
                    <Plus className="size-3" /> Wear
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Forgotten Pieces Spotlight */}
      {stats.forgotten.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-6 md:p-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-[#F26A4B]">
                <Clock className="size-3.5" />
                Rediscover Your Closet
              </p>
              <h2 className="mt-1 font-serif text-2xl tracking-[-0.02em]">
                Forgotten or Unworn Pieces ({stats.forgotten.length})
              </h2>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stats.forgotten.slice(0, 6).map(item => (
              <div key={item.id} className="flex flex-col justify-between rounded-xl border border-border bg-background/60 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <Thumb item={item} className="size-16 shrink-0 border border-border" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {(item.wearCount || 0) === 0 ? "Never logged as worn" : "Not worn in 30+ days"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/app/stylist?items=${encodeURIComponent(item.id)}`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium hover:border-primary"
                  >
                    <Layers className="size-3.5 text-[#F26A4B]" /> Style in Canvas
                  </Link>
                  <Link
                    href={`/app/matchbuy?itemId=${encodeURIComponent(item.id)}`}
                    className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                    title="Find matching pieces in MatchBuy"
                  >
                    <TrendingDown className="size-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
