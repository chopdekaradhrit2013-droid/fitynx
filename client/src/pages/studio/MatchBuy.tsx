import { MatchBuyPanel } from "@/components/matchbuy/MatchBuyPanel";
import { PageHeader } from "@/components/site/studio-ui";
import * as React from "react";

export default function MatchBuyPage() {
  const initialItemIds = React.useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const single = params.get("itemId");
    const multi = params.get("items");
    if (multi) return multi.split(",").filter(Boolean);
    if (single) return [single];
    return undefined;
  }, []);

  const initialBrief = React.useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      occasion: params.get("occasion") || undefined,
      vibe: params.get("vibe") || undefined,
      weather: params.get("weather") || undefined,
    };
  }, []);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="AI outfit completion & shopping"
        title="FITYNX MatchBuy."
        text="Identify the missing garment or accessory your closet needs, then discover real purchasable products ranked for colour, silhouette, and regional availability."
      />
      <MatchBuyPanel
        initialItemIds={initialItemIds}
        initialOccasion={initialBrief.occasion}
        initialVibe={initialBrief.vibe}
        initialWeather={initialBrief.weather}
      />
    </div>
  );
}
