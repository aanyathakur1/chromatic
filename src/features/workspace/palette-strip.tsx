import type { Swatch } from "@/domain/palette";

export const share = (fraction: number) => fraction > 0 && fraction < 0.0005 ? "<0.1%" : `${(fraction * 100).toFixed(1)}%`;

export function Palette({ colors, large = false }: { colors: Swatch[]; large?: boolean }) {
  return (
    <figure>
      <div className={`palette-strip${large ? " palette-large" : ""}`} aria-hidden="true">
        {colors.map(({ hex, proportion }, i) => (
          <span key={i} style={{ flexBasis: `${proportion * 100}%`, backgroundColor: hex }} />
        ))}
      </div>
      {large ? <figcaption>
        <ul className="palette-key mono" aria-label="Colors and coverage">
          {colors.map(({ hex, proportion }, i) => <li key={i}>
            <i style={{ backgroundColor: hex }} aria-hidden="true" /><span>{hex}</span><span>{share(proportion)}</span>
          </li>)}
        </ul>
      </figcaption> : <figcaption className="sr-only">
        {colors.map(({ hex, proportion }) => `${hex} ${share(proportion)}`).join(", ")}
      </figcaption>}
    </figure>
  );
}
