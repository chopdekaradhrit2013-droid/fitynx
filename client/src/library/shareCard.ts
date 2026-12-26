import type { FitBattleResult, FitScoreAnalysis } from "./types";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image for card export"));
    img.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3
): number {
  const words = text.split(/\s+/);
  let line = "";
  let lineCount = 0;
  let curY = y;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
      lineCount++;
      if (lineCount >= maxLines - 1) {
        // Draw final truncated line
        const rest = [line, ...words.slice(i + 1)].join(" ");
        let trimmed = rest;
        while (ctx.measureText(trimmed + "...").width > maxWidth && trimmed.length > 4) {
          trimmed = trimmed.slice(0, -1);
        }
        ctx.fillText(trimmed === rest ? trimmed : trimmed + "...", x, curY);
        return curY + lineHeight;
      }
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

function triggerDownload(canvas: HTMLCanvasElement, filename: string) {
  const url = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
}

export async function downloadFitScoreCardPng(analysis: FitScoreAnalysis, imageSrc: string): Promise<void> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Editorial warm dark canvas
  ctx.fillStyle = "#121110";
  ctx.fillRect(0, 0, W, H);

  // Subtle top accent border
  ctx.fillStyle = "#F26A4B";
  ctx.fillRect(0, 0, W, 10);

  // Header brand
  ctx.fillStyle = "#A39E98";
  ctx.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("FITYNX · FITSCORE AI VERDICT", 72, 82);

  // Score badge top right
  ctx.fillStyle = "#F26A4B";
  ctx.beginPath();
  ctx.roundRect(W - 260, 44, 188, 72, 36);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 34px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(`${analysis.overallScore.toFixed(1)} / 10`, W - 166, 92);
  ctx.textAlign = "left";

  // Photo container
  const photoX = 72;
  const photoY = 140;
  const photoW = W - 144;
  const photoH = 680;
  ctx.fillStyle = "#1D1B1A";
  ctx.beginPath();
  ctx.roundRect(photoX, photoY, photoW, photoH, 28);
  ctx.fill();

  try {
    const img = await loadImage(imageSrc);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(photoX, photoY, photoW, photoH, 28);
    ctx.clip();
    const scale = Math.max(photoW / img.width, photoH / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, photoX + (photoW - dw) / 2, photoY + (photoH - dh) / 2, dw, dh);
    ctx.restore();
  } catch {
    // ignore draw error
  }

  // Headline
  ctx.fillStyle = "#F7F5F2";
  ctx.font = "400 48px Georgia, serif";
  let nextY = wrapText(ctx, analysis.headline, 72, 892, W - 144, 56, 2);

  ctx.fillStyle = "#B5B0AA";
  ctx.font = "400 26px system-ui, -apple-system, sans-serif";
  nextY = wrapText(ctx, analysis.summaryExplanation, 72, nextY + 12, W - 144, 36, 3);

  // Top 3 score pills along bottom
  const topMetrics = [
    { label: "COLOUR", score: analysis.categories.colourCoordination.score },
    { label: "PROPORTIONS", score: analysis.categories.clothingProportions.score },
    { label: "COHERENCE", score: analysis.categories.overallCoherence.score },
  ];

  const barY = Math.max(nextY + 26, 1140);
  const cardW = (W - 144 - 36) / 3;
  topMetrics.forEach((m, idx) => {
    const cx = 72 + idx * (cardW + 18);
    ctx.fillStyle = "#1E1C1A";
    ctx.beginPath();
    ctx.roundRect(cx, barY, cardW, 112, 18);
    ctx.fill();

    ctx.fillStyle = "#A39E98";
    ctx.font = "600 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(m.label, cx + 22, barY + 40);

    ctx.fillStyle = "#F26A4B";
    ctx.font = "700 36px Georgia, serif";
    ctx.fillText(`${m.score.toFixed(1)}/10`, cx + 22, barY + 86);
  });

  ctx.fillStyle = "#7D7770";
  ctx.font = "500 20px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`${analysis.occasion} · Styled privately on fitynx`, 72, H - 42);

  triggerDownload(canvas, `fitynx-fitscore-${analysis.overallScore.toFixed(1)}.png`);
}

export async function downloadFitBattleCardPng(
  battle: FitBattleResult,
  slots: Array<{ label: string; image: string }>
): Promise<void> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#121110";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#F26A4B";
  ctx.fillRect(0, 0, W, 10);

  ctx.fillStyle = "#A39E98";
  ctx.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("FITYNX · FIT BATTLE", 72, 82);

  ctx.fillStyle = "#F7F5F2";
  ctx.font = "400 44px Georgia, serif";
  wrapText(ctx, battle.verdictHeadline, 72, 146, W - 144, 52, 2);

  const count = Math.min(2, slots.length);
  const gap = 28;
  const colW = (W - 144 - gap * (count - 1)) / count;
  const imgY = 240;
  const imgH = 660;

  for (let i = 0; i < count; i++) {
    const slot = slots[i];
    const metric = battle.outfits.find(o => o.label === slot.label) || battle.outfits[i];
    const x = 72 + i * (colW + gap);

    ctx.fillStyle = "#1D1B1A";
    ctx.beginPath();
    ctx.roundRect(x, imgY, colW, imgH, 24);
    ctx.fill();

    try {
      const img = await loadImage(slot.image);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, imgY, colW, imgH, 24);
      ctx.clip();
      const scale = Math.max(colW / img.width, imgH / img.height);
      ctx.drawImage(img, x + (colW - img.width * scale) / 2, imgY + (imgH - img.height * scale) / 2, img.width * scale, img.height * scale);
      ctx.restore();
    } catch {
      // ignore
    }

    // Badge
    ctx.fillStyle = battle.winnerLabel === slot.label ? "#F26A4B" : "#1D1B1A";
    ctx.beginPath();
    ctx.roundRect(x, imgY + imgH + 22, colW, 130, 18);
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "600 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(slot.label.toUpperCase(), x + 22, imgY + imgH + 60);

    ctx.font = "700 42px Georgia, serif";
    ctx.fillText(`${(metric?.overallScore ?? 7.5).toFixed(1)} / 10`, x + 22, imgY + imgH + 114);
  }

  ctx.fillStyle = "#B5B0AA";
  ctx.font = "400 24px system-ui, -apple-system, sans-serif";
  wrapText(ctx, battle.detailedComparison, 72, 1110, W - 144, 34, 4);

  ctx.fillStyle = "#7D7770";
  ctx.font = "500 20px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("Created with FITYNX FitScore AI", 72, H - 42);

  triggerDownload(canvas, `fitynx-fit-battle.png`);
}
