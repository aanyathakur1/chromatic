import { GRID_COLUMNS } from "@/domain/composition";
import { ASPECT_RATIOS, type ComposeDisplay } from "@/domain/studio-preferences";

export async function renderComposition(files: readonly File[], aspect: ComposeDisplay["aspect"]): Promise<Blob> {
  if (!files.length) throw new Error("The composition is empty.");
  const [w, h] = ASPECT_RATIOS[aspect];
  const rows = Math.ceil(files.length / GRID_COLUMNS);
  // Fit the complete sheet within 4096 pixels per axis, preserving integer cell ratios.
  const unit = Math.floor(Math.min(4096 / (GRID_COLUMNS * w), 4096 / (rows * h), 1600 / Math.max(w, h)));
  const width = unit * w;
  const height = unit * h;
  const canvas = document.createElement("canvas");
  canvas.width = GRID_COLUMNS * width;
  canvas.height = rows * height;
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    context.fillStyle = "#EDEDE7";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    for (const [index, file] of files.entries()) {
      // Decode one original at a time and release it before decoding the next.
      const url = URL.createObjectURL(file);
      const image = new Image();
      try {
        image.src = url;
        await image.decode();
        const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
        const cropWidth = width / scale;
        const cropHeight = height / scale;
        context.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2,
          cropWidth, cropHeight, (index % GRID_COLUMNS) * width, Math.floor(index / GRID_COLUMNS) * height, width, height);
      } finally {
        image.removeAttribute("src");
        URL.revokeObjectURL(url);
      }
    }
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG encoding failed.")), "image/png");
    });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
