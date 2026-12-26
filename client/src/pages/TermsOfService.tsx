import { Brand } from "@/components/site/Brand";
import { ArrowLeft, Scale } from "lucide-react";
import { Link } from "wouter";

const SECTIONS = [
  {
    title: "1. Acceptance of Terms",
    body: [
      "By accessing or using FITYNX (“the Service”), you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use the Service.",
    ],
  },
  {
    title: "2. Description of the Service",
    body: [
      "FITYNX provides digital wardrobe management, interactive outfit canvas composition, AI styling suggestions, trip capsule planning, and MatchBuy AI-assisted product discovery.",
      "AI outputs—including garment classification, color detection, outfit pairings, and MatchBuy style recommendations—are provided for informational and styling inspiration purposes only.",
    ],
  },
  {
    title: "3. Accounts & Acceptable Use",
    body: [
      "You may use FITYNX via guest mode, an email/password account, or Google Sign-In. You are responsible for maintaining the confidentiality of your account credentials and any activity performed under your session.",
      "You agree not to upload illegal, infringing, or harmful content, abuse or attempt to circumvent API rate limits, or scrape or disrupt the Service.",
    ],
  },
  {
    title: "4. Your Content & Ownership",
    body: [
      "You retain all rights and ownership over the garment photographs, wardrobe metadata, and outfit boards you upload or create in FITYNX.",
      "You grant FITYNX only the limited permission necessary to process your images and prompts to render your wardrobe, compose outfits, and return AI styling results back to you.",
    ],
  },
  {
    title: "5. MatchBuy & Third-Party Retailers",
    body: [
      "MatchBuy surfaces live product listings, prices, images, and links from independent third-party online retailers so you can complete an outfit.",
      "FITYNX does not sell, fulfill, ship, or warrant third-party merchandise. Product pricing, discounts, stock, and regional delivery availability can change on the merchant’s site at any time; where live verification is unavailable, MatchBuy labels availability as unverified. All purchases are completed directly with the respective retailer under their terms and return policies.",
    ],
  },
  {
    title: "6. Service Availability & Disclaimers",
    body: [
      "The Service is provided on an “as is” and “as available” basis without warranties of any kind, whether express or implied. Because FITYNX relies on external AI, weather, and search providers, occasional interruptions or rate limits may occur.",
      "To the maximum extent permitted by applicable law, FITYNX shall not be liable for any indirect, incidental, or consequential damages arising from your use of the Service or third-party retailer websites.",
    ],
  },
  {
    title: "7. Changes & Termination",
    body: [
      "We may update these Terms from time to time as new features are introduced. Continued use of FITYNX after updates constitutes acceptance of the revised Terms.",
      "You may stop using the Service and delete your stored wardrobe data from Studio Settings at any time.",
    ],
  },
];

export default function TermsOfService() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[960px] items-center justify-between px-5 py-4 md:px-10">
          <Link href="/" className="transition-opacity hover:opacity-80">
            <Brand />
          </Link>
          <div className="flex items-center gap-4 text-xs">
            <Link href="/privacy" className="text-muted-foreground hover:text-foreground transition-colors">
              Privacy Policy
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-[#F26A4B] transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              Back to home
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[960px] flex-1 px-5 py-14 md:px-10 md:py-20">
        <div className="border-b border-border pb-10">
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            Legal · Terms of Service
          </p>
          <h1 className="mt-4 font-serif text-4xl leading-[1.04] tracking-[-0.04em] md:text-6xl">
            Terms of <em className="not-italic text-[#F26A4B]">Service.</em>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">
            Effective date: April 2026 · Plain-language terms for using FITYNX and MatchBuy.
          </p>
        </div>

        <div className="mt-10 space-y-10">
          {SECTIONS.map((section) => (
            <section key={section.title} className="space-y-3">
              <h2 className="font-serif text-2xl tracking-[-0.02em] text-foreground">
                {section.title}
              </h2>
              <div className="space-y-2.5 text-sm leading-7 text-muted-foreground">
                {section.body.map((paragraph, i) => (
                  <p key={i}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-14 flex items-start gap-3 rounded-2xl border border-border bg-card p-5 text-xs leading-6 text-muted-foreground">
          <Scale className="mt-0.5 size-5 shrink-0 text-[#F26A4B]" />
          <div>
            <p className="font-semibold text-foreground">Questions about privacy or data handling?</p>
            <p className="mt-1">
              Read our <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">Privacy Policy</Link> for details on how garment photos, Google Sign-In, and MatchBuy searches are handled.
            </p>
          </div>
        </div>
      </main>

      <footer className="border-t border-border/60 bg-sidebar py-6">
        <div className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-4 px-5 text-xs text-muted-foreground md:px-10">
          <span>© {new Date().getFullYear()} FITYNX — Private AI Wardrobe Studio</span>
          <div className="flex items-center gap-5">
            <Link href="/privacy" className="hover:text-foreground">Privacy Policy</Link>
            <Link href="/terms" className="text-foreground font-medium">Terms of Service</Link>
            <Link href="/login" className="hover:text-foreground">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
