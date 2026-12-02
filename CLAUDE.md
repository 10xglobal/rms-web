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

## UI work

- Follow docs/design-brief.md for all UI work (palette, typography, cards, icon tiles, KPI cards, status pipelines, mobile patterns).
