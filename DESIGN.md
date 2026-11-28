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

Tailwind theme tokens and CSS variables live in `src/app/globals.css`. Both routes share a fluid outer gutter and a maximum editorial frame width. Use one-pixel rules, square corners, and flat surfaces. Preserve generous space between sections.

## Typography and composition

Use the system Helvetica/Arial stack for uppercase display and the system monospace stack for navigation, indices, and metadata. Display type uses tight tracking and compressed line height. Keep reading copy in sentence case with a short measure. No network fonts are needed.

The wordmark spans the landing frame. The tagline and action sit beside the dark figure plate on desktop and stack above it on phones. The plate is original SVG artwork derived from trigonometric curves and is labeled as an illustration. The Analyze, Compare, and Compose studies introduce the studio tools. The studio shows a three-column contact sheet at every supported width, with responsive section navigation. A fixed 4:3 preview frame crops thumbnails visually while the file dimensions remain visible in metadata.

## Shared patterns

- `SiteHeader`, `SiteFooter`, `SectionLabel`, and `StudioLink` share the editorial frame and language across routes.
- The `.action` classes provide rectangular primary and secondary controls with distinct disabled and focus states. Use links for navigation and buttons for actions.
- The drop zone pairs drag-and-drop with a keyboard-accessible file picker. Use live status for import progress, an alert for import errors, and per-photo removal labels.
- The Studio index opens one view at a time. Compose shows its upcoming status. The Analysis workspace uses proportional palette strips, shared metric axes with one tick per photograph, and a Lab scatter plot with marker area proportional to color weight. Use rules and spacing to group these figures. Keep technical annotations tied to real data or explicitly labeled illustrations.
- Match uses photo-led ranking rows with large cobalt scores, paired palette strips, and expandable score breakdowns. A dashed upload panel and thin rules distinguish controls from results. The ranking stacks on narrow screens.
- Limit motion to brief fades and state transitions. Respect reduced-motion preferences.
