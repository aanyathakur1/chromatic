import { ChromaticFigure } from "@/components/chromatic-figure";
import { SectionLabel, SiteFooter, SiteHeader, StudioLink } from "@/components/editorial";

const features = [
  { title: "Analyze", description: "Read the color, light, and contrast of a collection. See the palette that holds it together.", style: "analyze" },
  { title: "Compare", description: "Place a photograph against a reference collection and see where its visual qualities align.", style: "compare" },
  { title: "Compose", description: "Arrange a three-column sequence around the photographs you choose to anchor.", style: "compose" },
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main className="frame">
        <section className="hero">
          <h1 className="wordmark">CHROMATIC</h1>
          <div className="hero-intro">
            <h2>The mathematics<br />{" "}of taste.</h2>
            <p>Build a photographic collection in your browser. Chromatic explores how color and tone can inform creative direction.</p>
            <StudioLink />
          </div>
          <ChromaticFigure />
        </section>
        <section className="methods" aria-labelledby="methods-title">
          <div className="methods-heading">
            <h2 id="methods-title">Inside the studio</h2>
            <p className="mono">Upcoming tools</p>
          </div>
          <div className="methods-grid">
            {features.map(({ title, description, style }, index) => (
              <section className="method" key={title}>
                <SectionLabel>0{index + 1} / {title}</SectionLabel>
                <div className={`method-figure method-${style}`} aria-hidden="true">
                  {Array.from({ length: style === "compose" ? 9 : 5 }, (_, i) => <i key={i} />)}
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
              </section>
            ))}
          </div>
        </section>
        <SiteFooter><span>Chromatic</span><span>Photographs stay on your device</span></SiteFooter>
      </main>
    </>
  );
}
