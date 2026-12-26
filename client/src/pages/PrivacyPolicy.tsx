import { Brand } from "@/components/site/Brand";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Link } from "wouter";

const SECTIONS = [
  {
    title: "1. Overview",
    body: [
      "FITYNX (“FITYNX”, “we”, “our”) is a private AI wardrobe studio that helps you catalog clothing, compose outfits, pack for trips, and discover matching pieces via MatchBuy.",
      "This Privacy Policy explains what information is processed when you use FITYNX, how it is stored, and how you can export or delete your data at any time.",
    ],
  },
  {
    title: "2. Information You Provide",
    body: [
      "Account details: When you create an account with email and password, we store your name, email address, and a securely hashed credential. When you sign in with Google, we receive your Google profile name, email address, and profile photo URL solely to authenticate you and display your profile inside the studio.",
      "Wardrobe & outfit data: Garment photographs, names, categories, detected colors, saved outfits, notes, and trip plans that you add to your wardrobe.",
      "Guest mode: If you continue as a guest, your wardrobe is stored locally on your browser without linking to an external identity.",
    ],
  },
  {
    title: "3. How We Use Information",
    body: [
      "To authenticate your session and isolate your wardrobe, saved outfits, and preferences per account.",
      "To analyze uploaded garment images (detecting garment type, color, fit, and texture) and generate styling recommendations using Google Gemini AI.",
      "When you explicitly run MatchBuy’s product finder or travel packing features, relevant search queries (such as garment descriptions, budget filters, country, or optional PIN/postal code) or trip destination/dates are sent to external discovery and weather services (such as retail search providers, Open-Meteo weather forecasts, and India Post PIN lookup) solely to fulfill your request.",
      "We do not sell your personal information, serve third-party behavioral ads, or use your private wardrobe photographs to train public AI models.",
    ],
  },
  {
    title: "4. Storage, Retention & Security",
    body: [
      "Uploaded garment photos and wardrobe metadata are stored in your browser’s private local storage (IndexedDB / localStorage) and scoped to your user ID, while account authentication records are stored on our application server.",
      "We use HTTPS encryption in transit and industry-standard password hashing and signed session tokens for authentication.",
      "You retain full ownership of your uploaded photographs and wardrobe records.",
    ],
  },
  {
    title: "5. Google Sign-In & Third-Party Services",
    body: [
      "If you choose “Continue with Google”, Google’s OAuth 2.0 flow verifies your identity and shares only basic profile information (email, name, and avatar) with FITYNX. We do not request access to your Gmail, Drive, Contacts, or Calendar.",
      "Clicking external retailer links inside MatchBuy opens third-party shopping websites governed by their own privacy policies and terms.",
    ],
  },
  {
    title: "6. Your Controls (Export & Deletion)",
    body: [
      "Export: You can export your entire wardrobe and saved outfits as a JSON backup at any time from Settings inside the Studio.",
      "Delete: You can delete individual items, clear your wardrobe, or erase your account data in one click from Settings.",
      "If you signed in with Google, you can also revoke FITYNX’s access at any time from your Google Account permissions page.",
    ],
  },
];

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[960px] items-center justify-between px-5 py-4 md:px-10">
          <Link href="/" className="transition-opacity hover:opacity-80">
            <Brand />
          </Link>
          <div className="flex items-center gap-4 text-xs">
            <Link href="/terms" className="text-muted-foreground hover:text-foreground transition-colors">
              Terms of Service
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
            Legal · Privacy Policy
          </p>
          <h1 className="mt-4 font-serif text-4xl leading-[1.04] tracking-[-0.04em] md:text-6xl">
            Your closet stays <em className="not-italic text-[#F26A4B]">yours.</em>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">
            Effective date: April 2026 · Applies to FITYNX Web Studio, AI Stylist, and MatchBuy.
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
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#F26A4B]" />
          <div>
            <p className="font-semibold text-foreground">Need to manage or delete your data?</p>
            <p className="mt-1">
              Open <Link href="/app/settings" className="underline underline-offset-4 hover:text-foreground">Studio Settings</Link> to export a full JSON backup or clear your local wardrobe and session data at any time.
            </p>
          </div>
        </div>
      </main>

      <footer className="border-t border-border/60 bg-sidebar py-6">
        <div className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-4 px-5 text-xs text-muted-foreground md:px-10">
          <span>© {new Date().getFullYear()} FITYNX — Private AI Wardrobe Studio</span>
          <div className="flex items-center gap-5">
            <Link href="/privacy" className="text-foreground font-medium">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-foreground">Terms of Service</Link>
            <Link href="/login" className="hover:text-foreground">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
