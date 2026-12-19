# AGENTS.md – ha-house-doorbell-card

Sister project of ha-house-alarm-card; same working agreement, card rules and release flow (see its AGENTS.md): feature branch, commit locally, never push without request, syntax ≤ ES2019, no build step.

- `dist/house-doorbell-card.js` is the whole card. Tests: `node --test tests/*.mjs`. Demo: `docs/demo.html` (launch entry house-doorbell-preview, port 8791).
- The card hides itself with `hidden` and keeps getting states because of `connectedWhileHidden` (checked in the source of frontend 20261125.5, `hui-card.ts`).
- The pop-up and the list of handled rings belong to the page, not to the card element: Home Assistant makes new elements when views change.
- z-index 9990, below the keypad of house-alarm-card (9999).
- Never put real camera pictures, entity IDs or user names of the household into this repo.
