# Backend notes

Running list of API contract changes and backend decisions for Dasun. The contract itself lives in `frontend/src/lib/api/types.ts` and `docs/api-contract.md`. This file records what changed, when, and why.

## How to use this file

- After any change to `types.ts`, the mocks or `api-contract.md`, append a dated entry below (newest last).
- Keep entries short and specific. Name the endpoint or type, say what changed, and say what the backend must do.
- Record backend decisions here too (rounding rules, allocation order, permission checks, idempotency) so the mocks and the real backend stay aligned.

## Entry format

```
### YYYY-MM-DD: short title

- Type: new endpoint | changed field | new field | removed | decision
- Where: endpoint or type name, plus the files touched
- Change: what is different now
- Backend action: what Dasun needs to implement or confirm
```

## Entries

### 2026-12-02: outstanding charges endpoint for Record Payment

- Type: new endpoint
- Where: `GET /leases/{id}/outstanding-charges`, type `OutstandingCharge` (types.ts, services/leases.ts, mocks/server/handlers/portfolio.ts, mocks/domain/rules.ts, api-contract.md section 2.5)
- Change: returns every unpaid penalty and unpaid, non-void invoice balance on a lease, already sorted in AUTO allocation order (penalties, rent, maintenance, then oldest date, then id). Record Payment uses it to show outstanding items and to preview allocation before confirming.
- Backend action: implement with the same eligibility as `POST /payments` (same rows that AUTO allocation and MANUAL validation accept) so the preview always matches the result. Access SA, MG, AC, TN with the usual tenant lease scoping.

### 2026-12-02: seed lease with an upcoming rent revision

- Type: decision
- Where: mocks/seed/build.ts (lease index 7), mocks/__tests__/seed.test.ts
- Change: one seeded lease is now a 24 month term whose first anniversary is 10 days away, so the rent revision screens always have an upcoming revision. Mock data only, no contract change.
- Backend action: none. Reminder of the rule the screens rely on: only ACTIVE leases are revised, and a lease that ends before its anniversary is never revised.
