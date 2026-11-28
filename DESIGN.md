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
- Place palette swatches, the plain-English collection insight, and metric distributions alongside the labeled CIELAB plot on desktop. Keep mean and spread visible on each metric row and show one tick per photograph. Plot marker area represents color weight. Use expandable photo measurements and methodology for further inspection.
- Put ranked candidate images and cobalt scores at the center of Match. Keep the reference palette and weight sliders in a sticky right-side panel on wide screens. Collapse the sliders behind a labeled control on narrow screens. Offer a compact gallery and a comparison layout with side-by-side image and details when space permits. Candidate inspectors show paired palettes, component scores, and their explanation. Keep promotion and removal available in either view.
- In Compose, keep the photography in a three-column canvas. Place mode controls and scores in a right panel on desktop and below the photos on narrower screens, with jump controls between the panel and comparison grid. Position numbers, lock state, and keyboard Move and Swap buttons sit in the caption below each frame. Desktop dragging swaps two unlocked slots.
- Compare before and after in the same canvas so image size and position stay comparable. Place the two scores and their component changes together. Keep proposals separate from the saved layout until the user accepts them, and offer undo and reset in the panel. Put the methodology behind a disclosure.
- Keep buttons and links visibly focusable. Use live status for imports and storage operations, alerts for import errors, and named removal buttons. Ask for confirmation before clearing local data. Limit motion to brief state transitions and respect reduced-motion preferences.

## Local data

Studio discloses local storage in the application shell and in the Local data menu on small screens. Restore the user’s last workspace and views on load. Honor a workspace link that includes a section. Show restoration and storage failures near the workspace without shifting the rankings while weight changes are saved. Clear Collection removes references. Clear All Workspace Data removes references, candidates, and their analyses and resets preferences.

Compose order, valid locks, and mode restore with the local workspace. Clear All Workspace Data resets those preferences. Reset Layout restores reference order and unlocks the grid. Undo covers layout edits in the current session and restarts when collection membership changes.

Chromium 156 verification covered the default and compact Contact Sheet, Compose at widths from 320 to 1440 CSS pixels, and keyboard focus when jumping between the canvas and controls.
