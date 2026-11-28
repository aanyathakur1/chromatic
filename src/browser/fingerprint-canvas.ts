import { FINGERPRINT_HEIGHT, FINGERPRINT_WIDTH, type Fingerprint } from "@/domain/fingerprint";

const paper = "#EDEDE7";
const ink = "#171717";

export function drawFingerprint(context: CanvasRenderingContext2D, fingerprint: Fingerprint,
  x: number, y: number, width: number) {
  context.save();
  context.translate(x, y);
  context.scale(width / FINGERPRINT_WIDTH, width / FINGERPRINT_WIDTH);
  context.fillStyle = paper;
  context.fillRect(0, 0, FINGERPRINT_WIDTH, FINGERPRINT_HEIGHT);
  context.beginPath();
  context.rect(0, 0, FINGERPRINT_WIDTH, FINGERPRINT_HEIGHT);
  context.clip();
  for (const { hex, particles } of fingerprint.groups) {
    context.fillStyle = hex;
    context.globalAlpha = 0.76;
    for (let i = 0; i < particles.length; i += 3) {
      const size = particles[i + 2] * 1.65;
      context.fillRect(particles[i], particles[i + 1], size, size);
    }
  }
  context.restore();
}

export type FingerprintFormat = "artwork" | "poster";

export async function fingerprintPng(fingerprint: Fingerprint, format: FingerprintFormat, name: string) {
  const canvas = document.createElement("canvas");
  const poster = format === "poster";
  canvas.width = 2400;
  canvas.height = poster ? 2800 : 1040;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");

  if (poster) {
    context.fillStyle = paper;
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawFingerprint(context, fingerprint, 120, 680, 2160);
    context.fillStyle = ink;
    context.font = "40px monospace";
    context.fillText("CHROMATIC / VISUAL FINGERPRINT", 120, 160);
    context.font = "bold 168px Helvetica, Arial, sans-serif";
    context.fillText("An anatomy of taste.", 120, 400, 2160);
    context.font = "64px Helvetica, Arial, sans-serif";
    context.fillText(name, 120, 530, 2160);
    context.fillRect(120, 600, 2160, 2);

    const { palette, count, mean } = fingerprint.profile;
    context.font = "36px monospace";
    context.fillText("FIG. 01 / VISUAL FINGERPRINT", 120, 1690);
    context.fillText("PROPORTIONAL PALETTE", 120, 1900);
    let offset = 120;
    for (const { hex, proportion } of palette) {
      context.fillStyle = hex;
      context.fillRect(offset, 1940, 2160 * proportion, 140);
      offset += 2160 * proportion;
    }
    context.fillStyle = ink;
    context.fillText(`${count} ${count === 1 ? "PHOTOGRAPH" : "PHOTOGRAPHS"}`, 120, 2210);
    context.fillText(`BRIGHTNESS ${(100 * mean.brightness).toFixed(1)}%`, 120, 2290);
    context.fillText(`SATURATION ${(100 * mean.saturation).toFixed(1)}%`, 120, 2370);
    context.fillText(`TONAL CONTRAST ${(100 * mean.contrast).toFixed(1)}%`, 1260, 2290);
    context.fillText(`WARMTH ${mean.warmth.toFixed(1)} b*`, 1260, 2370);
    context.fillRect(120, 2510, 2160, 2);
    context.font = "60px Helvetica, Arial, sans-serif";
    context.fillText("The mathematics of taste.", 120, 2650);
  } else {
    drawFingerprint(context, fingerprint, 0, 0, canvas.width);
  }

  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error("Could not encode the PNG.")), "image/png"));
}
