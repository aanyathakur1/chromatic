const colors = ["#5d79ed", "#f2eee4", "#e98745", "#ec5640", "#a5a29a"];

export function ChromaticFigure() {
  const strands = Array.from({ length: 28 }, (_, strand) =>
    Array.from({ length: 86 }, (_, index) => {
      const angle = index / 86 * Math.PI * 2;
      const phase = strand / 28 * Math.PI * 2;
      const radius = 198 + 64 * Math.cos(angle * 3 + phase);
      const x = radius * Math.cos(angle * 2) + 18 * Math.sin(phase);
      const y = (radius * Math.sin(angle * 2) + 50 * Math.sin(angle * 3 + phase)) * 0.57;
      return { x: 448 + x * 0.96 - y * 0.28, y: 198 + x * 0.24 + y * 0.96 };
    })
  );

  return (
    <figure className="hero-figure">
      <div className="hero-plate">
        <svg viewBox="0 0 900 396" role="img" aria-label="Colored particles trace an interwoven mathematical curve on a coordinate grid">
          <defs>
            <pattern id="grid" width="34" height="34" patternUnits="userSpaceOnUse">
              <path d="M34 0H0V34" fill="none" stroke="#383837" strokeWidth="0.55" />
            </pattern>
          </defs>
          <rect width="900" height="396" fill="url(#grid)" />
          <g fill="none" stroke="#77746d" strokeWidth=".7" strokeDasharray="3 6">
            <path d="M0 198H900M448 0V396" />
            <ellipse cx="448" cy="198" rx="310" ry="148" />
          </g>
          <g className="hero-particles">
            {strands.map((points, strand) => (
              <path key={strand}
                d={points.map(({ x, y }) => `M${x.toFixed(1)} ${y.toFixed(1)}h.01`).join("")}
                fill="none" stroke={colors[Math.floor(strand / 4) % colors.length]}
                strokeWidth={strand % 7 === 0 ? 3.1 : 2} strokeLinecap="round"
                opacity={0.55 + (strand % 4) * 0.12} />
            ))}
          </g>
          <g fill="none" stroke="#bcb9ae" strokeWidth="1">
            <path d="M18 35V18H35M865 18H882V35M18 361V378H35M865 378H882V361" />
          </g>
        </svg>
        <span className="plate-label mono">01 / CHROMATIC FIELD</span>
        <span className="plate-coordinate mono">X / Y</span>
      </div>
      <figcaption className="mono figure-caption"><span>Fig. 01 — Parametric color study</span><span>Illustration</span></figcaption>
    </figure>
  );
}
