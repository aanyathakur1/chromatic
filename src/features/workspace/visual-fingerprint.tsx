import { memo, useEffect, useRef, useState } from "react";
import { drawFingerprint, fingerprintPng, type FingerprintFormat } from "@/browser/fingerprint-canvas";
import { collectionPngName } from "@/domain/studio-preferences";
import { FINGERPRINT_HEIGHT, FINGERPRINT_WIDTH, type Fingerprint } from "@/domain/fingerprint";

export const VisualFingerprint = memo(function VisualFingerprint({ fingerprint, name }: {
  fingerprint: Fingerprint;
  name: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    performance.mark("chromatic-fingerprint-draw-start");
    drawFingerprint(context, fingerprint, 0, 0, FINGERPRINT_WIDTH);
    performance.measure("chromatic-fingerprint-draw", "chromatic-fingerprint-draw-start");
    performance.clearMarks("chromatic-fingerprint-draw-start");
  }, [fingerprint]);

  async function download(format: FingerprintFormat) {
    setExporting(true);
    setNotice("");
    try {
      const png = await fingerprintPng(fingerprint, format, name.trim() || "Untitled collection");
      const url = URL.createObjectURL(png);
      const link = document.createElement("a");
      link.href = url;
      link.download = collectionPngName(name, `fingerprint-${format}`);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setNotice("Could not export the fingerprint PNG. Try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <figure className="fingerprint-sheet" aria-labelledby="fingerprint-title">
      <canvas ref={canvas} width={FINGERPRINT_WIDTH} height={FINGERPRINT_HEIGHT}
        role="img" aria-label="Generative particle artwork derived from the collection palette and tonal measurements" />
      <figcaption>
        <span className="mono figure-index">Fig. 01</span>
        <h3 id="fingerprint-title">Visual fingerprint</h3>
        <p>Palette coverage sets particle counts. CIELAB color relationships and tonal variation shape the field.</p>
        <p>This artwork interprets the measurements. Explore individual colors in the Color Map.</p>
        <div className="fingerprint-actions">
          <button className="action action-secondary" type="button" disabled={exporting}
            onClick={() => void download("artwork")}>Artwork PNG</button>
          <button className="action action-secondary" type="button" disabled={exporting}
            onClick={() => void download("poster")}>Poster PNG</button>
        </div>
        {notice && <p role="alert">{notice}</p>}
      </figcaption>
    </figure>
  );
});
