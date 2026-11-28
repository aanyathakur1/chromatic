import assert from "node:assert/strict";
import { test } from "node:test";
import { formatBytes, isSupportedImageHeader, MAX_FILE_BYTES, validateFile } from "../src/domain/collection.ts";

test("accepts supported file types and extension fallback for missing MIME", () => {
  assert.equal(validateFile({ name: "sample.jpg", type: "image/jpeg", size: 1 }), null);
  assert.equal(validateFile({ name: "sample.WEBP", type: "", size: MAX_FILE_BYTES }), null);
});

test("rejects unsupported, empty, and oversized files", () => {
  assert.match(validateFile({ name: "sample.png", type: "text/plain", size: 1 }), /JPEG/);
  assert.match(validateFile({ name: "sample.png", type: "image/png", size: 0 }), /empty/);
  assert.match(validateFile({ name: "sample.png", type: "image/png", size: MAX_FILE_BYTES + 1 }), /15 MiB/);
});

test("formats collection sizes with binary units", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1536), "1.5 KiB");
  assert.equal(formatBytes(1048576), "1.0 MiB");
});

test("checks actual supported image signatures", () => {
  assert.equal(isSupportedImageHeader(Uint8Array.of(0xff, 0xd8, 0xff)), true);
  assert.equal(isSupportedImageHeader(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), true);
  assert.equal(isSupportedImageHeader(new TextEncoder().encode("RIFF1234WEBP")), true);
  assert.equal(isSupportedImageHeader(new TextEncoder().encode("GIF89a")), false);
  assert.equal(isSupportedImageHeader(new TextEncoder().encode("RIFF1234WAVE")), false);
});
