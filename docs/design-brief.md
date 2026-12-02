# RMS Design Brief

Source: the four reference images in docs/reference/design/ (a mind map, a pitch deck, a feature sheet with phone mockups, and a roadmap sheet). They come from a construction marketplace concept.

**Use ONLY the look and feel.** Ignore the construction marketplace features (contractors, suppliers, delivery, POS, order tracking maps, revenue model). The RMS is a rental management tool for a housing complex.

Hex values below are estimated from the images, so treat them as the starting design tokens and keep them in one theme file.

**One primary navy.** The primary navy is #0F2A4A, defined once in `frontend/src/lib/theme.ts` (`NAVY`) and mirrored by the `--navy-800` token in `frontend/src/app/globals.css`, which `--primary` and `--sidebar` reference. The web manifest, the viewport theme colour, canvas drawing and the generated PWA icons read `NAVY`. A test (`src/lib/__tests__/theme.test.ts`) fails if any copy drifts. Never type the hex anywhere else.

## Colour palette

| Role | Hex | Use |
| --- | --- | --- |
| Navy 800 (primary navy) | #0F2A4A | Sidebar, hero bands, dark sections, headings, PWA theme colour |
| Navy 900 | #0B2038 | Deepest navy, text on amber, icon glyphs |
| Navy 700 | #1A3D66 | Hover on navy, dark cards |
| Blue 600 (primary action) | #1D5FD1 | Buttons, links, active nav, chart series |
| Amber 500 (accent) | #F5A623 | Highlights, key figures on dark, accent bars, logo accent |
| Amber 600 | #E08E0B | Amber hover and text on light |
| Page background | #F4F7FC | App background |
| Card surface | #FFFFFF | Cards |
| Border | #E3E8F2 | Card and table borders |
| Text primary | #0F1B3D | Body and headings on light |
| Text muted | #5B6785 | Secondary text, labels |
| Success green | #22A559 | Paid, occupied, completed |
| Warning orange | #F28C1B | Due soon, pending |
| Danger red | #E5484D | Overdue, penalties, errors |
| Purple | #7B4FD1 | Secondary category tile |
| Teal | #16A3A3 | Secondary category tile |
| Pink | #E04C7D | Secondary category tile |

Pattern: navy and amber carry the brand, blue is the interactive colour, and the green, orange, red, purple, teal and pink set is used for status and icon tiles.

## Typography

- Clean geometric sans serif (Inter or a similar family, system fallback).
- Page and section headings: semibold to bold, navy. Small uppercase or title case section labels with a coloured heading per category are common.
- KPI figures: large, bold, tabular numerals.
- Body and table text: regular, 14px; labels and captions: 12px muted.
- Money always shown as "Rs. 125,000.00" and dates as "02 Dec 2026" (see CLAUDE.md).

## Card styles

- White surface on the pale blue-grey page background.
- Generous radius (16px for cards, 12px for inner tiles and inputs, full pill for badges and buttons in mobile).
- 1px light border plus a very soft shadow. No heavy shadows.
- 16 to 24px padding. A card has a short heading, optional "View all" link at top right in blue, then content.
- Dark navy cards or bands are used for emphasis (hero banner, "how it works" strip), with white text and amber highlights.

## Icon tile style

- Rounded square tile (about 40 to 48px, 12px radius) filled with a solid brand colour (blue, purple, orange, green, teal, pink, amber), white outline icon centred.
- A lighter variant uses a pale tint of the colour as the tile background with a coloured icon, for use inside lists and KPI cards.
- Each category keeps one colour consistently across the app (for example billing is blue, maintenance is orange, inventory is purple).
- Line icons with consistent stroke weight, no mixed icon sets.

## KPI card layout

- Compact card: small muted label on top, large bold value below, optional small delta chip (for example "+12.0%" in green or red) next to the value.
- Optional coloured icon tile at top right or left.
- Grid of 2 columns on mobile, 4 columns on desktop.
- A featured KPI (for example total collected) may sit above the grid with a period selector ("This Month" dropdown) at the right.
- Examples for RMS: Occupied units, Vacant units, Collected this month, Outstanding balance, Expiring agreements.

## Status pipeline style

- Horizontal stepper: circular icon nodes joined by arrows or lines, with a short label under each node.
- Each step has its own colour; completed steps are filled, the current step is highlighted, upcoming steps are muted outline.
- On a navy band the labels are white and the connectors are light.
- Roadmap variant: coloured phase header chips (blue, purple, orange, green, navy) above white cards with a bold coloured title and a checklist.
- RMS uses: Invoice (Draft, Sent, Partly paid, Paid, Overdue), Lease (Active, Expiring, Ended), Move-out (Inspection, Comparison, Deductions, Signatures, Settlement).
- Status badges: small pill, tinted background with matching darker text (green paid, orange due soon, red overdue, grey draft).

## Mobile screen patterns

- Phone frame layout with status bar, then a greeting header ("Good Morning, name") and a notification bell at the right.
- Rounded search field under a hero card with a short headline.
- Horizontal row of 4 to 5 category icon tiles with tiny labels, with a "View all" link.
- Vertical lists of cards with a small thumbnail or icon tile, title, subtitle, and a trailing blue pill button or chevron.
- Progress bars (thin, rounded, green or blue) with a percentage on list items.
- Detail screens: back arrow with title top left, a status line under the title in a status colour, then stacked cards.
- Floating circular blue "+" action button at the bottom right for primary create actions.
- Bottom tab bar with 5 items (icon above label), the active tab in blue.

## Desktop dashboard pattern

- Left navy sidebar with logo and navigation, top bar with search, notifications and user menu.
- Row of KPI cards, then a two column area with a donut or bar chart card on the left and a "Recent activity" list card on the right.
- Donut chart with legend and a centred percentage for progress or collection rate; bar charts use blue and green series.

## Tone

- Professional, friendly, uncluttered. Plenty of white space, short labels, no marketing copy in the product UI.
