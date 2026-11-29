# Apex Component Specifications

> Design tokens, color contrast, typography scale, and spacing live in `docs/design/apex-design.md` §3–§5 (`app/globals.css` is the single source of truth).
> Rules enforced by automated tests reference their test file directly.

---

## 1. Navigation

### 1.1 Priority Order (Single Source of Truth)
- Pages are ordered by priority in a single list: `NAV_PAGES_BY_RANK` (`components/layout/nav-items.ts`). Both desktop and mobile navigation derive from this list; order is never duplicated per viewport.
- Current order: Live (Race Centre — defaults to recent race replay when no live session is active), Season, Grid, News, Circuits, Anthology, Machinery, Glossary.

### 1.2 Desktop (`md` and above)
- **Home (`APEX ARCHIVE`) is always centered:** horizontally centered within both the navbar and viewport (tolerance ≤ 1 px).
- **Locale switcher on the right edge, separated from page links:** sits in its own edge column behind a subtle hairline divider. A matching spacer column on the left preserves true optical centering.
- **Unified rhythm:** edge-to-switcher, switcher-to-links, and links-to-logo spacing share one token (`--nav-g`).
- **Center-outward ordering:** highest-priority item sits immediately left of the logo, second immediately right, third next left, fourth next right, and so on.
- **Symmetry and equal slots:** equal slot widths with matching slot counts on both sides; odd page counts leave the outermost right slot empty so the logo never shifts.
- **Zero overflow:** labels never wrap or clip in either EN or TR. Between `md` and `xl`, the bar stacks into two rows (logo + locale switcher on top, balanced links below); `xl` and above is single-row.
- **Interactive states:**
  - Active page: accent text + accent underline.
  - Hover: brighter text + subtle underline.
  - Keyboard focus: visible accent ring.
  - Home active state: visually distinct from standard page tabs, refined and minimal (no solid red filled box).

### 1.2.1 Season / Year Selector
- On Grid and detail pages, render clean year entries directly without grouping under decade headings (`2020s`, `2010s`, etc.); use a slightly wider spacing gap to visually separate decades.

### 1.3 Mobile (below `md`)
- Bottom dock: Home + top-ranked pages (`MOBILE_DOCK_PAGE_COUNT`), with remaining pages inside the `+` overflow sheet in the same priority order.
- Active Home tab uses a solid accent fill; active interior pages use a tinted accent pill + accent label.

Tests: `tests/nav-items.test.ts` (order, symmetry, empty slot handling, center-outward layout, mobile ordering).

---

## 2. Home Page

### 2.1 News Card
- Section heading is strictly **"News" / "Haberler"** (no editorial nicknames).
- Renders **3 stories** (`HOME_NEWS_COUNT` in `lib/home/homeLayout.ts`), matching the server query limit, filling the card height evenly without dead vertical gaps.

### 2.2 On This Day Card
- Never displays an unrelated stock or generic photo. Asset fallback order (`lib/home/onThisDayImage.ts`):
  1. Winning car of that season,
  2. Winning driver,
  3. Circuit.
- If none is available, falls back cleanly to a typographic presentation. Image attribution is always visible on the card.

Tests: `tests/on-this-day-image.test.ts`.

### 2.3 Hero: Weekend Schedule & Live Fallback
- The viewer must immediately know when each session starts and in which timezone.
- Schedule sits in its own dedicated panel whose header states the viewer's timezone once and explicitly (e.g. `Your time · GMT+3`).
- Each row shows session name, day/date, and prominent local start time; track-local time appears as a compact secondary label (`Track …` / `Pist …`, avoiding the ambiguous word "Local").
- The Race row carries the accent highlight; finished sessions dim and display a completed indicator.
- Sessions shown in chronological order: FP1, Sprint (when scheduled), Qualifying, Race.
- **Live / Replay fallback:** when no live session is active or live upstream feeds are unavailable, the hero presents the replay module. The **"Lights out"** fallback panel appears only during an active race when neither live order nor replay data can be rendered: five start lights animate on and extinguish together, accompanied by an elapsed race clock and a note that official results appear shortly after the chequered flag. `"Lights out"` stays in English across all locales. Once the flag falls, the panel transitions to a chequered-flag state linking to the round page.

### 2.4 Paddock Bento: Right Column
- Vertically split into two equal-height cards sharing the same card shell: **Last Race Winner** on top, **Anthology** below.
- Winner card displays driver number, full name, team (team color on accent rail, number, and subtle ambient glow), race name, circuit, date, and a link to full results, plus driver portrait with attribution when available.
- The hero does not duplicate the last-race winner summary.
- On mobile, the bento columns scroll horizontally at equal width (`w-[min(85vw,22rem)]`), preserving the equal-height split in the right column.

---

## 3. Tech Glossary: Tyre Thermal Windows

Component: `components/glossary/TyreThermalWindows.tsx`.

- **Surface & depth:** dark translucent card layering with crisp `1px` translucent borders, subtle inner top-edge highlight, and restrained compound-tinted ambient bleed rather than flat low-contrast boxes.
- **Typography:** balanced hierarchy combining scannable editorial labels with tabular numeric readouts (avoiding raw monospace wall-of-text density).
- **Contextual explanation panels** (Graining / Blistering): interactive expandable/contextual cards rather than static paragraphs bolted to the bottom.
- **C1–C5 compound selector:** fluid segmented pill control with a spring-animated active pill indicator and subtle compound-colored ambient illumination.
- **Interactive thermal gauge:** continuous radial/linear scrubbing across Cold / Operating Window / Overheating zones, with a subtle breathing pulse on the Peak Grip zone, spring transitions on compound switch, and live thermal risk feedback (graining vs. blistering) as the user drags or scrubs temperature.
- **KPI cards:** airy metric tiles for Warm-up Rate, Wear Resistance, and Min/Max Thresholds with subtle micro-indicators.
- **Touch ergonomics:** comfortably thumb-operable across mobile and tablet viewports.

---

## 4. Grid Page

Component: `components/standings/GarageTeamPanel.tsx` (`/grid`).

- **Fixed constructor grouping:** always grouped by team (no team/driver sort toggle).
- **Card anatomy:** constructor identity and season car on the left, driver slots and season point bars on the right, unified with team-color accents and smooth edge transitions.
- **Framing standard:**
  - **Car slots:** `3:2` or `16:9` side-profile or three-quarter shots with at least `10%` breathing room so nose and rear wing never clip against the card edge, oriented left-to-right for visual consistency.
  - **Driver portraits:** horizontal framing aligned so eye level sits near the upper `35–40%` vertical axis, keeping helmet/head clearance intact and gaze directed inward.

### 4.1 Per-Team Car & Driver `object-position` Calibration
1. **Mercedes-AMG:** Car (W17/W16): `center 60%`; Kimi Antonelli: `center 25%`; George Russell: `center 30%`.
2. **Scuderia Ferrari:** Car (SF-26/SF-25): `center 50%`; Lewis Hamilton: `center 20%`; Charles Leclerc: `50% 25%`.
3. **McLaren:** Car (MCL39): `center 45%`; Lando Norris: `center 30%`; Oscar Piastri: `center 20%`.
4. **Red Bull Racing:** Car (RB21/RB22): `55% 50%`; Max Verstappen: `center 30%`; Liam Lawson: `center 25%`.
5. **Racing Bulls (VCARB):** Car: `center 50%`; Driver 1: `center 30%`; Driver 2: `center 30%`.
6. **Alpine:** Car (A526): `60% 50%`; Pierre Gasly: `center 25%`; Jack Doohan / Franco Colapinto: `40% 30%`.
7. **Haas F1 Team:** Car: `65% 50%`; Esteban Ocon: `center 15%`; Oliver Bearman: `center 30%`.
8. **Audi (Sauber):** Car: `center 50%`; Nico Hülkenberg: `center 25%`; Gabriel Bortoleto: `50% 25%`.
9. **Williams:** Car (FW47): `center 55%`; Carlos Sainz: `center 20%`; Alex Albon: `center 25%`.
10. **Aston Martin:** Car (AMR26): side-profile dynamic track framing; Fernando Alonso: `center 25%`; Lance Stroll: `center 25%`.
11. **Cadillac F1 Team:** Car: `60% 50%`; Valtteri Bottas: `center 25%`; Sergio Pérez: `center 25%`.

### 4.2 Surface & Photographic Treatment
1. **Bottom scrim:** driver cards use a dark progressive bottom vignette (`linear-gradient(to top, rgba(10,10,10,0.85) 0%, rgba(10,10,10,0.2) 40%, transparent 100%)`) + compact progressive blur in the lower text zone.
2. **Consistent color grading:** subtle contrast/saturation normalization (`contrast(1.05) saturate(0.9)`) across photography.
3. **Race number watermark:** large low-opacity (`8–12%`) Barlow Condensed race number anchored in the upper-right corner of driver tiles.

---

## 5. Home Page: Brand Identity Band

- The top of the home hero includes a concise brand identity band (`components/home/HeroBrandBar.tsx`) immediately establishing Apex as a Formula 1 archive and live telemetry hub without crowding the hero visual.

---

## 6. Tech Glossary: Compounds, Concept Cards & Regulation Eras

- **Tyre compounds (`TyreCompoundExplorer.tsx`):** compact interactive 7-compound rack where selecting any compound expands its technical characteristics smoothly, avoiding redundant horizontal side-by-side carousels.
- **Concept cards (`TermDossierCard.tsx`):** give each technical illustration prominent visual breathing room so readers can inspect the diagram alongside its definition.
- **Regulation eras (`RegulationErasPanel.tsx`):** break dense historical rule prose into an interactive era timeline paired with concise, scannable impact cards and previous/next navigation.

---

## 7. Team Detail Page

Page: `app/[locale]/teams/[constructorId]/page.tsx`.

- **Surface & accent discipline:** deep dark neutral canvas (`#0a0a0a`), bento cards on `--surface` (`#141414`) with `1px` `#262626` border, `16px` radius (`rounded-2xl`), and a hairline top-edge specular highlight (`rgba(255,255,255,0.06)`). Use constructor primary color with restraint; reserve Apex Red (`#ff1801`) strictly for active states and live indicators.
- **Typography:** Barlow Condensed (tight leading `0.92–1.05`, `-0.02em` tracking) for hero titles and headline figures; Inter (`16px`, `1.5–1.75` line-height, `#e6e6e6`) for editorial history; JetBrains Mono (`tabular-nums`, `12–14px`, uppercase `+0.1em` tracking) for telemetry and metadata.
- **Layout modules:**
  - **Cinematic Hero (~45vh):** atmospheric paddock/car imagery with dark vignette, condensed team moniker, chassis badge, and active standing rank.
  - **Fast Facts Ribbon:** sculpted monospaced telemetry tiles for Championships, GP Entries, Pole Positions, and Win Rate.
  - **Dual Driver Modules:** paired interactive driver cards with condensed race numbers, season point deltas, and a vertical team-color accent bar (`w-1 rounded-full`).
  - **Editorial Legacy & Season Scrubber:** horizontal year scrubber for exploring historical seasons with smooth spring transitions (`damping: 1.0`, `response: 0.35s`).

---

## 8. Driver Detail Page

Page: `app/[locale]/drivers/[driverId]/page.tsx`.

- **Surface & accent discipline:** `--bg` (`#0a0a0a`) canvas, `--surface` (`#141414`) bento cards with `1px` `#262626` borders, `16px` radius, and subtle top-edge specular highlights. Team color serves as a precision signal (vertical rail `w-1 rounded-full`, active season badges, delta pills).
- **Typography:** oversized Barlow Condensed name and permanent racing number rendered as a semi-translucent backdrop watermark; Inter (`16px`, `1.6` line-height) for biographical chapters; JetBrains Mono (`tabular-nums`, `13–15px`) for career stats.
- **Layout modules:**
  - **Split Driver Hero:** portrait with dark gradient falloff paired with condensed driver name, championship rank badge, and team/chassis tag.
  - **Career Telemetry Strip:** high-contrast tiles for World Titles, GP Entries, Wins, Podiums, Pole Positions, and Career Points.
  - **Active Season Pulse & Teammate Head-to-Head:** round-by-round finishing strip (purple for fastest lap, green for net gain) alongside a compact qualifying/race teammate comparison.
  - **Chronological Story Chapters:** career narrative divided into scannable era chapters rather than a single wall of text.

---

## 9. Circuit Detail Page

Page: `app/[locale]/circuits/[id]/page.tsx`.

- **Surface & accent discipline:** `--bg` (`#0a0a0a`) canvas, `--surface` (`#141414`) modules with `1px` `--hairline` (`#262626`) borders and `16px` radius. Apex Red (`#ff1801`) marks active status badges; telemetry purple (`#b356fe`) is reserved exclusively for official lap records.
- **Typography:** Barlow Condensed (`-0.02em` tracking, `0.92` line-height) for the hero circuit name; JetBrains Mono (`tabular-nums`, `13–15px`) for lap length, lap count, gear shifts, and sector data; Inter (`16px`, `1.6` line-height) for editorial circuit brief.
- **Layout modules:**
  - **Track Hero (~40vh):** full-bleed circuit photography with progressive dark scrim, monumental circuit title, country/schedule badge, and active layout metadata.
  - **Interactive Sector & Telemetry Map:** SVG track trace with sector boundaries, speed-trap and DRS zone markers (for DRS seasons), and interactive corner pins displaying apex speed and gear selection.
  - **Elevation Profile Ribbon:** clean elevation curve across lap distance with monospaced altitude delta markers.
  - **Fast Facts Strip:** non-duplicated tiles for Lap Distance, Laps, Total Race Distance, and All-Time Lap Record.
  - **Technical Demands Module:** structured cards for tyre stress, downforce level, overtaking difficulty, and safety car profile.
