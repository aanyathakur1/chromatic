import { isSupportedImageHeader, MAX_PIXELS } from "@/domain/collection";

const PREVIEW_EDGE = 640;
const ANALYSIS_EDGE = 128;

function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number, edge: number) {
  const scale = Math.min(1, edge / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
}

export async function decodePreview(file: File) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!isSupportedImageHeader(header)) throw new Error("This file does not contain a JPEG, PNG, or WebP image.");

  const sourceUrl = URL.createObjectURL(file);
  const image = new Image();

  try {
    image.src = sourceUrl;
    try {
      await image.decode();
    } catch {
      throw new Error("This image could not be decoded.");
    }
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) throw new Error("This image has invalid dimensions.");
    if (width * height > MAX_PIXELS) throw new Error("This image exceeds 24 megapixels.");

    const canvas = document.createElement("canvas");

    try {
      sizeCanvas(canvas, width, height, ANALYSIS_EDGE);
      const context = canvas.getContext("2d", { colorSpace: "srgb" });
      if (!context) throw new Error("A preview could not be created.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height, { colorSpace: "srgb" }).data;
      // Resizing resets the context before drawing the independently sized preview.
      sizeCanvas(canvas, width, height, PREVIEW_EDGE);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const preview = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("A preview could not be created."));
        }, "image/webp", 0.85);
      });
      return { preview, width, height, pixels };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    image.removeAttribute("src");
    URL.revokeObjectURL(sourceUrl);
  }
}
