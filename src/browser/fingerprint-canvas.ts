import { FINGERPRINT_HEIGHT, FINGERPRINT_WIDTH, type Fingerprint } from "@/domain/fingerprint";

const paper = "#EDEDE7";
const ink = "#171717";

export function drawFingerprint(context: CanvasRenderingContext2D, fingerprint: Fingerprint,
  x: number, y: number, width: number) {
  context.save();
  context.translate(x, y);
  context.scale(width / FINGERPRINT_WIDTH, width / FINGERPRINT_WIDTH);
  context.fillStyle = fingerprint.background;
  context.fillRect(0, 0, FINGERPRINT_WIDTH, FINGERPRINT_HEIGHT);
  context.beginPath();
  context.rect(0, 0, FINGERPRINT_WIDTH, FINGERPRINT_HEIGHT);
  context.clip();
  for (const { hex, particles } of fingerprint.groups) {
    context.fillStyle = hex;
    for (let i = 0; i < particles.length; i += 3) {
      const size = particles[i + 2];
      context.globalAlpha = 0.48 + 0.5 * Math.min(1, size / 2);
      context.fillRect(particles[i] - size / 2, particles[i + 1] - size / 2, size * 1.55, size);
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
    context.fillStyle = ink;
    context.font = "36px monospace";
    context.fillText("CHROMATIC", 120, 155);
    context.textAlign = "right";
    context.fillText("COLLECTION STUDIES / 01", 2280, 155);
    context.textAlign = "left";
    context.fillRect(120, 204, 2160, 2);
    context.font = "bold 174px Helvetica, Arial, sans-serif";
    context.fillText("Visual Fingerprint", 109, 405, 2160);
    context.font = "59px Helvetica, Arial, sans-serif";
    context.fillText(name, 120, 536, 2160);
    drawFingerprint(context, fingerprint, 120, 665, 2160);

    const { palette, count, mean } = fingerprint.profile;
    context.fillStyle = ink;
    context.font = "36px monospace";
    context.fillText("01  /  MEASURED PALETTE", 120, 1730);
    context.textAlign = "right";
    context.fillText(`${count} ${count === 1 ? "PHOTOGRAPH" : "PHOTOGRAPHS"}`, 2280, 1730);
    context.textAlign = "left";
    let offset = 120;
    for (const { hex, proportion } of palette) {
      context.fillStyle = hex;
      context.fillRect(offset, 1780, 2160 * proportion, 172);
      offset += 2160 * proportion;
    }
    context.fillStyle = ink;
    context.fillRect(120, 2075, 2160, 2);
    const metrics = [
      ["BRIGHTNESS", `${(100 * mean.brightness).toFixed(1)}%`],
      ["SATURATION", `${(100 * mean.saturation).toFixed(1)}%`],
      ["LIGHT–DARK CONTRAST", `${(100 * mean.contrast).toFixed(1)}%`],
      ["WARMTH", `${mean.warmth.toFixed(1)} b*`],
    ];
    metrics.forEach(([label, value], i) => {
      const x = 120 + i * 550;
      context.font = "34px monospace";
      context.fillText(label, x, 2180);
      context.font = "72px Helvetica, Arial, sans-serif";
      context.fillText(value, x, 2306);
    });
    context.fillRect(120, 2500, 2160, 2);
    context.font = "60px Helvetica, Arial, sans-serif";
    context.fillText("The mathematics of taste.", 120, 2645);
  } else {
    drawFingerprint(context, fingerprint, 0, 0, canvas.width);
  }

  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error("Could not encode the PNG.")), "image/png"));
}
