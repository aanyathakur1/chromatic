import Link from "next/link";

export function SiteHeader({ studio = false }: { studio?: boolean }) {
  return (
    <header className="site-header frame">
      <Link className="brand" href="/" aria-label="Chromatic home">
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
        CHROMATIC
      </Link>
      <p className="mono site-caption">{studio ? "Creative workspace" : "Computational creative direction"}</p>
      <Link className="mono header-link" href={studio ? "/" : "/studio/"}>
        {studio ? "Back to index" : "Enter studio"}
      </Link>
    </header>
  );
}

export function StudioLink() {
  return <Link className="action action-primary" href="/studio/">Enter Studio</Link>;
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="mono section-label">{children}</p>;
}

export function SiteFooter({ children }: { children: React.ReactNode }) {
  return <footer className="site-footer mono">{children}</footer>;
}
