# RMS project rules

Web-based Rental Management System (RMS) for a housing complex. These rules are permanent.

## Source documents

- docs/RMS_Requirements.pdf: client requirements
- docs/RMS_Technical_Proposal.docx: approved architecture and scope
- docs/reference/design/*: visual style reference only. Use ONLY the look and feel: navy and amber palette, rounded cards, colored icon tiles, KPI cards, status pipelines, clean dashboard layout. Ignore the construction marketplace features.

## Repository layout and ownership

- Monorepo with two folders: /frontend (Next.js, owned by Dunith) and /backend (NestJS, owned by Dasun).
- Never touch /backend while working on frontend tasks, except to create an empty placeholder README.

## Writing rules

- NEVER use the em dash character anywhere: code, comments, UI copy, docs, commit messages. Use commas, periods, colons or parentheses instead.
- NEVER add any AI or Claude attribution, watermark, "Generated with", "Co-Authored-By" or similar in code, comments, docs, commit messages or PR descriptions.

## Git

- Commit messages follow Conventional Commits (feat:, fix:, chore:, refactor:, docs:, style:, test:) in plain English, short and specific.

## Code standards

- TypeScript strict mode everywhere. No "any" unless justified in a comment.
- Money is always handled as integer cents or a decimal library on the frontend, never raw float math. Currency is LKR, formatted "Rs. 125,000.00".
- Timezone is Asia/Colombo. Dates are displayed as "02 Dec 2026".

## Frontend and API

- The frontend talks to the backend ONLY through the typed API layer in frontend/src/lib/api. Until the backend exists, that layer is backed by mock data so the UI is fully clickable.
- Keep the API contract in frontend/src/lib/api/types.ts and docs/api-contract.md in sync. This is the contract Dasun will implement.
- After any change to types.ts, mocks or api-contract.md, append a dated entry to docs/backend-notes.md.

## Mobile-first

RMS is a MOBILE-FIRST platform. Most users (managers, accountants, maintenance staff and tenants) work on phones. Desktop is the enhancement, not the base. These rules are permanent.

- Design and build for 360 to 430px width first. Add tablet (768px) and desktop (1280px) layouts with Tailwind min-width breakpoints (sm:, md:, lg:) only. Never use max-* variants.
- Navigation: a bottom tab bar on mobile (Home, plus 3 role-specific tabs, plus More) like the reference phone screens. The sidebar appears only from lg: up. Tabs per role live in `MOBILE_TABS` in frontend/src/lib/auth/navigation.ts.
- Touch targets are at least 44x44px. Primary actions sit in thumb reach (sticky bottom action bar or a floating action button, see components/common/fab.tsx).
- On mobile, data tables become card lists. Every DataTable must support a card layout below md:.
- Forms are single column on mobile, with correct input types (tel, email, numeric inputmode). Multi-step forms are full-screen steps.
- Dialogs become bottom sheets on mobile.
- Filters open in a bottom sheet. Search sits at the top of the screen.
- Camera-friendly uploads (accept="image/*" capture) for photos in inspections and maintenance.
- Pull to refresh where lists are shown, skeletons for loading.
- Test every screen at 375px first, then 768px and 1280px. Nothing may scroll sideways.
- The app is an installable PWA (manifest, icons, offline page, service worker in frontend/public/sw.js). The service worker also hosts the MSW worker, so never register a second worker on the same scope.

## UI work

- Follow docs/design-brief.md for all UI work (palette, typography, cards, icon tiles, KPI cards, status pipelines, mobile patterns).
