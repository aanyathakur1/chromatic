# Chromatic design system

Chromatic is a computational creative direction platform. Its tagline is “The mathematics of taste.” The landing page uses the scale and annotation of an editorial exhibition. The studio gives the same grid and typography a quieter hierarchy so the photographs can lead.

## Tokens

| Role | Value | Application |
| --- | --- | --- |
| Paper | `#EDEDE7` | Main background and inset control surfaces |
| Ink | `#171717` | Text and strong rules |
| Cobalt | `#2445C6` | Primary actions, focus, and the active section |
| Burnt orange | `#A14825` | Illustration accents |
| Vermilion | `#BA3729` | Artwork and destructive or error emphasis |
| Line | `#AAA99E` | Dividers, metadata rules, and upload boundary |
| Muted ink | `#54544D` | Secondary copy and annotations |

Tailwind theme tokens and CSS variables live in `src/app/globals.css`. The landing page uses a fluid outer gutter and a maximum editorial frame width. Studio uses smaller gutters and takes the available width. Both routes use one-pixel rules, square corners, and flat surfaces.

## Typography and composition

Use the system Helvetica/Arial stack for uppercase display and the system monospace stack for navigation, indices, and metadata. Display type uses tight tracking and compressed line height. Keep reading copy in sentence case with a short measure. No network fonts are needed.

The wordmark spans the landing frame. The tagline and action sit beside the dark figure plate on desktop and stack above it on phones. The plate is original SVG artwork derived from trigonometric curves and is labeled as an illustration. The Analyze, Compare, and Compose studies introduce the studio tools.

## Studio workspace

- Use a compact application header and a narrow, sticky desktop navigation rail. On small screens, put the workspace links in a row above the content. Preserve the landing page’s oversized wordmark, figure, and editorial spacing.
- Prefer concise titles, closely grouped controls, and thin rules. Keep body copy and control labels readable at 100% browser zoom. Use 1440 × 900 and 1280 × 800 as desktop review sizes and check the three workspaces at phone widths.
- Keep the contact sheet prominent. Collapse the drag-and-drop target after the first import. Keep add, clear, and analysis actions near the sheet. The default Contact Sheet uses three columns and shows a numbered caption with dimensions and a secondary filename. Compact switches to six thumbnails across on desktop. Keep three columns on phones with different crop heights.
- Place palette swatches, the collection insight, and metric distributions alongside the Color map on desktop. Show the average, directional endpoints, and a short reading on each metric row. Use one tick per photograph and keep variation statistics in a disclosure. Each dot in the map represents a single photograph’s palette cluster, sized by its contribution to the collection. Use expandable photo measurements and methodology for further inspection.
- Put ranked candidate images and cobalt scores at the center of Match. Keep the reference palette, preset selector, and sliders in a sticky right-side panel on wide screens. Collapse the sliders behind a labeled control on narrow screens. Offer a compact gallery with thin palette strips beneath photos and a comparison layout with side-by-side image and details when space permits. Candidate inspectors show paired palettes, component scores, and their explanation. Keep promotion and removal available in either view.
- Compose uses three columns in Edit, Preview, and each side of Compare. Edit places position numbers and keyboard Move and Swap controls beneath photographs. A cobalt outline and a labeled toggle mark a locked position. Preview and Compare give the crop the full frame and omit editing captions. Compare uses matching image sizes and keeps the two sheets aligned on phones.
- Keep composition controls sticky and independently scrollable on desktop. On narrow screens use a panel below the photos with jump controls. Fit to screen sets the sheet scale from the available viewport and row count. Edit retains a minimum width for its controls on compact screens. Match the 1:1, 3:4, or 4:3 center crops in the canvas and PNG. Use a paper-colored background for transparent pixels and empty export cells.
- Show overall and component scores together and name the active mode’s priorities. Keep proposed layouts separate until accepted and keep undo visible. Place formulas and color definitions behind disclosures.
- Keep buttons and links visibly focusable. Use live status for imports and storage operations, alerts for import errors, and named removal buttons. Ask for confirmation before clearing local data. Limit motion to brief state transitions and respect reduced-motion preferences.

## Analysis figures and export

The framed Visual Fingerprint takes the larger share of the Analysis hero. Its caption introduces the artwork in plain language and places the generation method in a disclosure. On phones the caption sits below the plate. The artwork projects three-dimensional particle clusters shaped by the collection’s Lab colors and their local variation. The neutral substrate follows measured lightness. The field is static.

The Color Map uses Green, Red, More Blue, and More Yellow at the plot edges. Fixed scale is the default for comparing collections. Zoom to colors fits the visible cluster centers at one scale on both axes, and the status identifies the active scale. The caption explains that lightness does not determine position. Numbered thumbnails match contact-sheet order, and selecting one isolates its measured colors. A cobalt ring locates the inspected color, even when dots coincide. Hover previews a source. Click, tap, and keyboard focus select it. The inspector pairs the actual photograph with the swatch, hex, within-photo coverage, and collection weight. The native color list provides access to every point. Filenames and Lab coordinates sit in secondary text and technical details. Light & tone uses illustrative ramps, one dark line per photograph, and a cobalt average diamond. The four readings explain the measures and interpret the collection’s averages and spread. Full measurements and threshold definitions sit behind disclosures.

The 2,400 × 2,800 poster sets a large Visual Fingerprint title above the collection name and shared plate. A wider swatch strip and aligned metric columns give the measurements a distinct hierarchy. Artwork export uses the full 2,400 × 1,040 plate. Both exports reuse the Canvas drawing routine at fixed dimensions. The [Phase 5B.2 comparisons](docs/phase-5b-geometry/README.md) show the geometry studies and poster proofs. The [Phase 5B.1 captures](docs/phase-5b-refinement/README.md) show the Analysis layout.

The Sample collections disclosure sits beside the Collection controls, before the contact sheet. Opening it reveals all three studies and their descriptions. Replacing photographs requires confirmation. They contrast warm sunset and stone, cool urban structures, and strong colors across architecture and landscapes. The photography credit link opens the local attribution page.

## Local data

Studio discloses local storage in the application shell and in the Local data menu on small screens. Restore the user’s last workspace and views on load. Honor a workspace link that includes a section. Show restoration and storage failures near the workspace without shifting the rankings while weight changes are saved. Clear Collection removes references. Clear All Workspace Data removes references, candidates, and their analyses and resets preferences.

Compose order, valid locks, mode, view, crop, and fit setting restore with the local workspace. Clear All Workspace Data resets those preferences. Reset Layout restores reference order and unlocks the grid. Undo covers layout edits in the current session and restarts when collection membership changes.

Review at normal browser zoom from 320 to 1440 CSS pixels. Check that the desktop panel remains accessible and the paired grids match in three columns.
