import { Button } from "@/components/ui/button";
import { createFastThumbnail, readFile } from "@/lib/imaging";
import { cn } from "@/lib/utils";
import { Camera, ImagePlus, RefreshCw, Sparkles, Trash2, Upload } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

const OCCASION_OPTIONS = [
  "Everyday / Casual",
  "Work / Smart Casual",
  "Date Night",
  "Party / Night Out",
  "Formal / Wedding",
  "College / Streetwear",
  "Travel / Airport",
];

const STYLE_OPTIONS = [
  "Open / Balanced",
  "Minimal & Clean",
  "Streetwear / Relaxed",
  "Classic / Tailored",
  "Bold / Expressive",
  "Old Money / Quiet Luxury",
];

export interface FitScoreUploadCardProps {
  image: string | null;
  imageThumb: string | null;
  occasion: string;
  stylePreference: string;
  busy: boolean;
  onImageChange: (full: string | null, thumb: string | null) => void;
  onOccasionChange: (val: string) => void;
  onStylePreferenceChange: (val: string) => void;
  onAnalyze: () => void;
}

const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;

export async function processSelectedOutfitFile(file: File): Promise<{ full: string; thumb: string }> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select a valid image file (JPG, PNG, or WEBP).");
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error("Photo exceeds 15 MB. Please choose a smaller image.");
  }
  const raw = await readFile(file);
  const [full, thumb] = await Promise.all([
    createFastThumbnail(raw, 960, 0.85),
    createFastThumbnail(raw, 360, 0.72),
  ]);
  return { full, thumb };
}

export function FitScoreUploadCard({
  image,
  occasion,
  stylePreference,
  busy,
  onImageChange,
  onOccasionChange,
  onStylePreferenceChange,
  onAnalyze,
}: FitScoreUploadCardProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [processingFile, setProcessingFile] = React.useState(false);

  const handleFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setProcessingFile(true);
    try {
      const { full, thumb } = await processSelectedOutfitFile(file);
      onImageChange(full, thumb);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load outfit photo.");
    } finally {
      setProcessingFile(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
      {/* Upload / Preview Frame */}
      <div
        onDragOver={e => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "relative flex min-h-[360px] flex-col items-center justify-center overflow-hidden rounded-2xl border bg-card p-6 transition-all",
          dragging ? "border-[#F26A4B] bg-[#F26A4B]/5 ring-2 ring-[#F26A4B]/30" : "border-border",
          !image && "border-dashed"
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="hidden"
          onChange={e => {
            void handleFiles(e.target.files);
            if (e.target) e.target.value = "";
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={e => {
            void handleFiles(e.target.files);
            if (e.target) e.target.value = "";
          }}
        />

        {image ? (
          <div className="relative flex w-full flex-col items-center gap-4">
            <div className="relative max-h-[430px] w-full overflow-hidden rounded-xl border border-border bg-background/80">
              <img
                src={image}
                alt="Uploaded outfit preview"
                className="mx-auto max-h-[430px] w-auto object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || processingFile}
                onClick={() => fileInputRef.current?.click()}
                className="gap-1.5 text-xs"
              >
                <RefreshCw className="size-3.5" />
                Replace photo
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || processingFile}
                onClick={() => cameraInputRef.current?.click()}
                className="gap-1.5 text-xs"
              >
                <Camera className="size-3.5" />
                Retake
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy || processingFile}
                onClick={() => onImageChange(null, null)}
                className="gap-1.5 text-xs text-destructive hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
                Remove
              </Button>
            </div>
          </div>
        ) : (
          <div className="max-w-sm text-center">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-border bg-background text-[#F26A4B] shadow-xs">
              <ImagePlus className="size-6" />
            </div>
            <h2 className="mt-5 font-serif text-2xl tracking-[-0.03em]">
              Drop your outfit photo here
            </h2>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Full-body or mirror shots work best so FitScore AI can evaluate top, bottom, proportions, and footwear together.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <Button
                type="button"
                disabled={processingFile}
                onClick={() => fileInputRef.current?.click()}
                className="gap-2"
              >
                <Upload className="size-4" />
                {processingFile ? "Preparing photo..." : "Upload Photo"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={processingFile}
                onClick={() => cameraInputRef.current?.click()}
                className="gap-2"
              >
                <Camera className="size-4" />
                Take Photo
              </Button>
            </div>
            <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              JPG · PNG · WEBP · Private to your account
            </p>
          </div>
        )}
      </div>

      {/* Styling Context & Launch */}
      <div className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6 md:p-7">
        <div className="space-y-6">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#F26A4B]">
              Step 1 · Set Context
            </p>
            <h3 className="mt-2 font-serif text-2xl tracking-[-0.03em]">
              Tell your stylist where you’re headed.
            </h3>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              FitScore checks your colour balance, proportions, and existing Fitynx closet pieces against your chosen setting and aesthetic.
            </p>
          </div>

          {/* Occasion */}
          <div>
            <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              Occasion
            </p>
            <div className="flex flex-wrap gap-1.5">
              {OCCASION_OPTIONS.map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onOccasionChange(opt)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs transition-all",
                    occasion === opt
                      ? "border-primary bg-primary text-primary-foreground font-medium"
                      : "border-border bg-background text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                  )}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* Style Preference */}
          <div>
            <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              Target Style Vibe
            </p>
            <div className="flex flex-wrap gap-1.5">
              {STYLE_OPTIONS.map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onStylePreferenceChange(opt)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs transition-all",
                    stylePreference === opt
                      ? "border-[#F26A4B] bg-[#F26A4B]/12 text-foreground font-medium"
                      : "border-border bg-background text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                  )}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-8 space-y-3 border-t border-border pt-6">
          <Button
            type="button"
            size="lg"
            disabled={!image || busy || processingFile}
            onClick={onAnalyze}
            className="w-full gap-2 text-sm"
          >
            <Sparkles className="size-4" />
            {busy ? "Analysing your outfit..." : "Run FitScore AI Analysis"}
          </Button>
          <p className="text-center text-[11px] leading-4 text-muted-foreground">
            Constructive styling critique · Checks your owned wardrobe first · Zero body criticism
          </p>
        </div>
      </div>
    </div>
  );
}
