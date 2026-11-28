import type { Metadata } from "next";
import { SiteHeader } from "@/components/editorial";
import { CollectionWorkspace } from "@/features/workspace/collection-workspace";

export const metadata: Metadata = { title: "Studio" };

export default function StudioPage() {
  return (
    <>
      <SiteHeader studio />
      <CollectionWorkspace />
    </>
  );
}
