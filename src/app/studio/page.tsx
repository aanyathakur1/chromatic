import type { Metadata } from "next";
import Link from "next/link";
import { CollectionWorkspace } from "@/features/workspace/collection-workspace";

export const metadata: Metadata = { title: "Studio" };

export default function StudioPage() {
  return (
    <>
      <header className="studio-header">
        <Link className="brand" href="/" aria-label="Chromatic home">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          CHROMATIC
        </Link>
        <h1>Studio</h1>
        <p>Photos and analysis are stored locally in this browser on this device.</p>
      </header>
      <CollectionWorkspace />
    </>
  );
}
