import { EmptyState, Field, LinkButton, PageHeader, Thumb } from "@/components/site/studio-ui";
import { Button } from "@/components/ui/button";
import { api, type WeatherData } from "@/lib/api";
import { actions, uid, useStore } from "@/lib/store";
import { GARMENT_TYPES, type Look, type WardrobeItem } from "@/lib/types";
import { AlertTriangle, CalendarDays, CloudSun, Loader2, Plus, Repeat, X } from "lucide-react";
import * as React from "react";
import { Link } from "wouter";
import { toast } from "sonner";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: "long" }).format(new Date(iso + "T12:00:00"));

function daysBetween(isoA: string, isoB: string): number {
  const a = new Date(isoA + "T12:00:00").getTime();
  const b = new Date(isoB + "T12:00:00").getTime();
  return Math.round(Math.abs(a - b) / (24 * 60 * 60 * 1000));
}

function getWeatherAlerts(look: Look | undefined, weather: WeatherData | null, items: WardrobeItem[]): string[] {
  if (!look || !weather) return [];
  const pieces = look.items
    .map(li => items.find(i => i.id === li.itemId))
    .filter((i): i is WardrobeItem => Boolean(i));
  const alerts: string[] = [];

  if (weather.isRain || weather.category === "rainy") {
    const vulnerable = pieces.filter(
      p => p.type === "loafers" || p.type === "leather_jacket" || p.type === "sneakers"
    );
    if (vulnerable.length > 0) {
      alerts.push(`Rainy forecast (${weather.condition}): swap ${vulnerable[0].name} for weather-safe boots or shell outer.`);
    }
  }

  if (weather.category === "hot" || weather.temperatureC >= 29) {
    const heavy = pieces.filter(p => GARMENT_TYPES[p.type].warmth >= 3);
    if (heavy.length > 0) {
      alerts.push(`Warm weather (${weather.temperatureC}°C): ${heavy[0].name} may overheat — consider lighter layering.`);
    }
  }

  if (weather.category === "cold" || weather.temperatureC <= 13) {
    const hasWarm = pieces.some(p => GARMENT_TYPES[p.type].warmth >= 3);
    if (!hasWarm) {
      alerts.push(`Chilly forecast (${weather.temperatureC}°C): add a coat, knit, or jacket for warmth.`);
    }
  }

  return alerts;
}

function getRepeatAlerts(
  entryId: string | null,
  targetLookId: string,
  targetDate: string,
  plan: Array<{ id: string; lookId: string; date: string }>,
  allLooks: Look[],
  items: WardrobeItem[]
): string[] {
  const targetLook = allLooks.find(l => l.id === targetLookId);
  if (!targetLook) return [];
  const targetAnchorIds = new Set(
    targetLook.items
      .map(li => items.find(i => i.id === li.itemId))
      .filter((i): i is WardrobeItem => Boolean(i))
      .filter(i => ["top", "dress", "outerwear"].includes(GARMENT_TYPES[i.type].group))
      .map(i => i.id)
  );

  const notes: string[] = [];
  for (const other of plan) {
    if (entryId && other.id === entryId) continue;
    const gap = daysBetween(other.date, targetDate);
    if (gap > 10) continue;

    if (other.lookId === targetLookId) {
      notes.push(`Exact same outfit already scheduled on ${fmt(other.date)} (${gap === 0 ? "same day" : `${gap}d apart`}).`);
      break;
    }

    const otherLook = allLooks.find(l => l.id === other.lookId);
    if (!otherLook) continue;
    const shared = otherLook.items.find(li => targetAnchorIds.has(li.itemId));
    if (shared) {
      const pieceName = items.find(i => i.id === shared.itemId)?.name || "anchor piece";
      notes.push(`Shares "${pieceName}" with ${fmt(other.date)} (${gap === 0 ? "same day" : `${gap}d apart`}).`);
      break;
    }
  }

  return notes;
}

export default function Plan() {
  const allLooks = useStore(s => s.looks);
  const savedLooks = allLooks.filter(l => l.saved);
  const recentLooks = allLooks.filter(l => !l.saved).slice(0, 8);
  const plan = useStore(s => s.plan);
  const items = useStore(s => s.items);

  const [date, setDate] = React.useState(today());
  const [lookId, setLookId] = React.useState("");
  const [city, setCity] = React.useState("Mumbai");
  const [weather, setWeather] = React.useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = React.useState(false);

  const t = today();
  const upcoming = plan.filter(p => p.date >= t);
  const past = plan.filter(p => p.date < t).reverse();

  const fetchWeather = React.useCallback(async (cityName: string) => {
    setWeatherLoading(true);
    try {
      const res = await api.weather.current({ city: cityName.trim() || undefined });
      setWeather(res);
    } catch {
      // keep silent on initial optional check
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void fetchWeather(city);
  }, []);

  const draftRepeatWarnings = React.useMemo(
    () => (lookId && date ? getRepeatAlerts(null, lookId, date, plan, allLooks, items) : []),
    [lookId, date, plan, allLooks, items]
  );

  const draftWeatherWarnings = React.useMemo(() => {
    const look = allLooks.find(l => l.id === lookId);
    return getWeatherAlerts(look, weather, items);
  }, [lookId, allLooks, weather, items]);

  const add = () => {
    if (!lookId) return;
    actions.addPlan({ id: uid(), lookId, date, note: "" });
    const look = allLooks.find(l => l.id === lookId);
    if (look) {
      actions.logItemsWorn(look.items.map(i => i.itemId));
    }
    toast.success(`Scheduled for ${fmt(date)} · wear logged!`);
  };

  const row = (p: (typeof plan)[number], muted?: boolean) => {
    const look = allLooks.find(l => l.id === p.lookId);
    const pieces = (look?.items ?? []).map(li => items.find(i => i.id === li.itemId)).filter(Boolean).slice(0, 4);
    const weatherWarnings = muted ? [] : getWeatherAlerts(look, weather, items);
    const repeatWarnings = muted ? [] : getRepeatAlerts(p.id, p.lookId, p.date, plan, allLooks, items);

    return (
      <li key={p.id} className={`rounded-xl border border-border bg-card p-4 transition-all duration-200 hover:shadow-sm ${muted ? "opacity-60" : ""}`}>
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{fmt(p.date)}</p>
            <p className="mt-1.5 truncate font-serif text-xl tracking-[-0.02em]">{look?.title ?? "Look no longer available"}</p>
          </div>
          <div className="hidden gap-1.5 sm:flex">{pieces.map(i => i && <Thumb key={i.id} item={i} className="size-12 border border-border" />)}</div>
          <button
            onClick={() => actions.removePlan(p.id)}
            aria-label="Remove from calendar"
            className="rounded-full p-2 text-muted-foreground transition-all duration-150 hover:bg-destructive/10 hover:text-destructive active:scale-90"
          >
            <X className="size-4" />
          </button>
        </div>

        {(weatherWarnings.length > 0 || repeatWarnings.length > 0) && (
          <div className="mt-3 space-y-1.5 border-t border-border/60 pt-2.5">
            {weatherWarnings.map((w, i) => (
              <p key={`w_${i}`} className="flex items-start gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span>{w}</span>
              </p>
            ))}
            {repeatWarnings.map((r, i) => (
              <p key={`r_${i}`} className="flex items-start gap-1.5 text-[11px] text-[#F26A4B]">
                <Repeat className="mt-0.5 size-3.5 shrink-0" />
                <span>{r}</span>
              </p>
            ))}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="The rhythm"
        title="Outfit calendar."
        text="Decide tomorrow’s outfit tonight with live weather fabric advisories and repeat-outfit checks."
      />

      {/* Live Weather Advisory Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-[#F26A4B]/12 text-[#F26A4B]">
            <CloudSun className="size-5" />
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              Live Weather Check
            </p>
            <p className="text-xs font-medium text-foreground">
              {weather
                ? `${weather.location}: ${weather.temperatureC}°C · ${weather.condition} (${weather.summary})`
                : "Enter your city to check forecast warnings for scheduled outfits"}
            </p>
          </div>
        </div>
        <form
          onSubmit={e => {
            e.preventDefault();
            void fetchWeather(city);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={city}
            onChange={e => setCity(e.target.value)}
            placeholder="City (e.g. Mumbai)"
            className="w-36 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
          />
          <Button type="submit" size="sm" variant="outline" disabled={weatherLoading} className="text-xs h-8">
            {weatherLoading ? <Loader2 className="size-3.5 animate-spin" /> : "Check"}
          </Button>
        </form>
      </div>

      {allLooks.length === 0 && plan.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-7" />}
          title={items.length === 0 ? "No clothes uploaded yet" : "Your calendar is clear."}
          text={
            items.length === 0
              ? "You haven’t uploaded any clothes yet. Upload photos of your wardrobe pieces to begin composing and scheduling your daily outfits."
              : "Decide or save a look in the Stylist first, then schedule it for any day."
          }
          action={
            items.length === 0 ? (
              <LinkButton href="/app">Upload clothes to wardrobe</LinkButton>
            ) : (
              <LinkButton href="/app/stylist">Open the stylist</LinkButton>
            )
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[.7fr_1.3fr]">
          <div className="h-fit rounded-2xl border border-border bg-card p-5 md:p-7">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Plan a look</p>
            <div className="mt-6 space-y-5">
              <Field label="Date">
                <input type="date" className="studio-input" value={date} min={t} onChange={e => setDate(e.target.value)} />
              </Field>
              <Field label="Outfit to wear">
                <select className="studio-input" value={lookId} onChange={e => setLookId(e.target.value)}>
                  <option value="">Choose an outfit…</option>
                  {savedLooks.length > 0 && (
                    <optgroup label="Saved Outfits">
                      {savedLooks.map(l => (
                        <option key={l.id} value={l.id}>
                          {l.title} — {l.occasion}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {recentLooks.length > 0 && (
                    <optgroup label="Recent Stylist & Roulette Looks">
                      {recentLooks.map(l => (
                        <option key={l.id} value={l.id}>
                          {l.title} — {l.occasion}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </Field>

              {(draftWeatherWarnings.length > 0 || draftRepeatWarnings.length > 0) && (
                <div className="space-y-2 rounded-xl border border-[#F26A4B]/30 bg-[#F26A4B]/5 p-3 text-[11px]">
                  {draftWeatherWarnings.map((w, idx) => (
                    <p key={`dw_${idx}`} className="flex items-start gap-1.5 text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span>{w}</span>
                    </p>
                  ))}
                  {draftRepeatWarnings.map((r, idx) => (
                    <p key={`dr_${idx}`} className="flex items-start gap-1.5 text-[#F26A4B]">
                      <Repeat className="mt-0.5 size-3.5 shrink-0" />
                      <span>
                        {r}{" "}
                        <Link href="/app/stylist" className="underline">
                          Try another look
                        </Link>
                      </span>
                    </p>
                  ))}
                </div>
              )}

              <Button className="w-full" disabled={!lookId || !date} onClick={add}>
                <Plus className="size-4" /> Add to calendar
              </Button>
            </div>
          </div>

          <div className="space-y-8">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Upcoming</p>
              {upcoming.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">No upcoming outfits planned.</p>
              ) : (
                <ul className="mt-4 space-y-2.5">{upcoming.map(p => row(p))}</ul>
              )}
            </div>
            {past.length > 0 && (
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Past outfits</p>
                <ul className="mt-4 space-y-2.5">{past.map(p => row(p, true))}</ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
