import { Brand } from "@/components/site/Brand";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { SharedFitRecord } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ArrowRight, CheckCircle2, Loader2, Sparkles, Swords, Trophy, Vote } from "lucide-react";
import * as React from "react";
import { Link, useParams } from "wouter";
import { toast } from "sonner";

export default function SharedFitPage() {
  const params = useParams() as { id?: string };
  const shareId = params.id || "";

  const [loading, setLoading] = React.useState(true);
  const [share, setShare] = React.useState<SharedFitRecord | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [votedChoice, setVotedChoice] = React.useState<string | null>(() => {
    try {
      return localStorage.getItem(`fitynx_poll_vote_${shareId}`);
    } catch {
      return null;
    }
  });
  const [voting, setVoting] = React.useState(false);

  React.useEffect(() => {
    if (!shareId) return;
    setLoading(true);
    api.fitscore
      .getShare(shareId)
      .then(res => {
        setShare(res.share);
        document.title = `${res.share.authorName}'s FitScore · FITYNX`;
      })
      .catch(err => setError(err instanceof Error ? err.message : "Shared link not found."))
      .finally(() => setLoading(false));
  }, [shareId]);

  const handleVote = async (label: string) => {
    if (!share || votedChoice) return;
    setVoting(true);
    try {
      const res = await api.fitscore.voteShare(share.id, label);
      setShare(res.share);
      setVotedChoice(label);
      try {
        localStorage.setItem(`fitynx_poll_vote_${share.id}`, label);
      } catch {
        // ignore
      }
      toast.success(`Voted for ${label}!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit vote.");
    } finally {
      setVoting(false);
    }
  };

  const totalVotes = share?.battle
    ? Object.values(share.battle.votes).reduce((acc, v) => acc + v, 0)
    : 0;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border/60 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1040px] items-center justify-between px-5 py-4 md:px-10">
          <Link href="/">
            <Brand />
          </Link>
          <Button asChild size="sm">
            <Link href="/signup" className="gap-1.5 text-xs">
              Try FitScore AI <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1040px] flex-1 px-5 py-12 md:px-10">
        {loading ? (
          <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="size-6 animate-spin text-[#F26A4B]" />
            <p className="text-xs">Loading shared FitScore...</p>
          </div>
        ) : error || !share ? (
          <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center">
            <h1 className="font-serif text-3xl">Link Unavailable</h1>
            <p className="mt-2 text-xs text-muted-foreground">{error || "This shared look could not be found."}</p>
            <Button asChild className="mt-6">
              <Link href="/">Go to FITYNX Home</Link>
            </Button>
          </div>
        ) : share.kind === "fitscore" && share.fitscore ? (
          <div className="rounded-3xl border border-border bg-card p-6 md:p-10 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
                  {share.authorName}’s FitScore Card · {share.occasion}
                </p>
                <h1 className="mt-2 font-serif text-3xl md:text-5xl tracking-[-0.03em]">
                  {share.fitscore.headline}
                </h1>
              </div>
              <div className="rounded-2xl bg-[#F26A4B] px-5 py-3 text-white text-center">
                <span className="font-serif text-4xl leading-none">{share.fitscore.overallScore.toFixed(1)}</span>
                <span className="ml-1 font-mono text-xs">/ 10</span>
              </div>
            </div>

            <div className="grid gap-8 md:grid-cols-[280px_1fr]">
              {share.fitscore.imageThumb && (
                <div className="overflow-hidden rounded-2xl border border-border bg-background">
                  <img src={share.fitscore.imageThumb} alt="Shared outfit" className="aspect-[3/4] w-full object-cover" />
                </div>
              )}
              <div className="space-y-5">
                <p className="text-sm leading-7 text-foreground/90">{share.fitscore.summaryExplanation}</p>
                <div className="space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    Stylist Strengths
                  </p>
                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    {share.fitscore.strengths.map((s, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        ) : share.kind === "battle" && share.battle ? (
          <div className="space-y-8">
            <div className="rounded-3xl border border-border bg-card p-6 md:p-8">
              <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
                <Swords className="size-3.5" />
                {share.authorName}’s Fit Battle Poll · {share.occasion}
              </p>
              <h1 className="mt-2 font-serif text-3xl md:text-4xl tracking-[-0.03em]">
                {share.battle.verdictHeadline}
              </h1>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{share.battle.detailedComparison}</p>
              <p className="mt-3 font-mono text-[11px] text-foreground">
                {totalVotes} friend {totalVotes === 1 ? "vote" : "votes"} cast · AI verdict:{" "}
                {share.battle.outcome === "tie" ? "Tied (Equally Strong)" : share.battle.winnerLabel}
              </p>
            </div>

            <div className={cn("grid gap-5", share.battle.outfits.length === 2 ? "md:grid-cols-2" : "md:grid-cols-3")}>
              {share.battle.outfits.map(o => {
                const count = share.battle!.votes[o.label] || 0;
                const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                const isVoted = votedChoice === o.label;

                return (
                  <div
                    key={o.label}
                    className={cn(
                      "flex flex-col justify-between rounded-2xl border bg-card p-4 transition-all",
                      isVoted ? "border-[#F26A4B] ring-2 ring-[#F26A4B]/30" : "border-border"
                    )}
                  >
                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold uppercase tracking-wider">{o.label}</span>
                        <span className="font-serif text-2xl">
                          {o.overallScore.toFixed(1)}
                          <span className="text-xs text-muted-foreground">/10</span>
                        </span>
                      </div>

                      {o.imageThumb && (
                        <div className="aspect-[3/4] overflow-hidden rounded-xl border border-border bg-background">
                          <img src={o.imageThumb} alt={o.label} className="h-full w-full object-cover" />
                        </div>
                      )}

                      <p className="mt-3 font-mono text-[10px] uppercase tracking-wider text-[#F26A4B]">
                        {o.aestheticTag}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">{o.standoutStrength}</p>

                      {totalVotes > 0 && (
                        <div className="mt-3 space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span>Friend votes</span>
                            <span className="font-mono font-semibold">{pct}% ({count})</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-accent">
                            <div className="h-full rounded-full bg-[#F26A4B]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      )}
                    </div>

                    <Button
                      type="button"
                      disabled={Boolean(votedChoice) || voting}
                      variant={isVoted ? "default" : "outline"}
                      onClick={() => void handleVote(o.label)}
                      className="mt-4 w-full gap-1.5 text-xs"
                    >
                      {isVoted ? <Trophy className="size-3.5" /> : <Vote className="size-3.5" />}
                      {isVoted ? `You voted ${o.label}` : votedChoice ? "Vote recorded" : `Vote for ${o.label}`}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="mt-12 rounded-2xl border border-border bg-card/70 p-6 text-center">
          <Sparkles className="mx-auto size-5 text-[#F26A4B]" />
          <p className="mt-2 font-serif text-xl">Score your own outfits with FitScore AI</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Catalog your clothes once, get 9-point stylist critiques, and find affordable upgrades matched to your closet.
          </p>
          <Button asChild size="sm" className="mt-4">
            <Link href="/signup">Open FITYNX Studio</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
