export const MAX_PHOTOS = 24;
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_PIXELS = 24_000_000;

const formats = new Map([
  ["image/jpeg", /\.jpe?g$/i],
  ["image/png", /\.png$/i],
  ["image/webp", /\.webp$/i],
]);

export function validateFile(file: { name: string; type: string; size: number }) {
  const supported = formats.has(file.type) ||
    ((!file.type || file.type === "application/octet-stream") &&
      [...formats.values()].some((extension) => extension.test(file.name)));

  if (!supported) return "Choose a JPEG, PNG, or WebP image.";
  if (!file.size) return "This file is empty.";
  if (file.size > MAX_FILE_BYTES) return "This file exceeds 15 MiB.";
  return null;
}

export function isSupportedImageHeader(bytes: Uint8Array) {
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((value, index) => bytes[offset + index] === value);

  return startsWith([0xff, 0xd8, 0xff]) ||
    startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ||
    (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8));
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
