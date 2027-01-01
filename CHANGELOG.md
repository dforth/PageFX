# Changelog

PageFX follows semantic versioning. The version appears in the `PageFX.js`
header and in `PageFX.version`; `package.json` mirrors it and a test checks
they agree.

## 1.3.0 (2027-01-01)

- Date triggers fire on the next eligible page view or refresh once the
  `repeatHours` window has passed, in any tab. The per-tab session flag is
  gone; the rate-limit stamp is the only gate. Old `pagefx.session.*`
  markers are never read, so tabs open across the update heal on their next
  fire.

## 1.2.1 (2026-12-31)

- Fixed the halloween ghost face: `ellipse()` calls chained into one path,
  rendering the eyes and mouth as a single blob.

## 1.2.0 (2026-12-31)

- New effects: hearts, halloween, rain, storm.

## 1.1.0 (2026-12-31)

- Fireworks polish: six shell types (chrysanthemum, peony, willow, ring,
  crackle, palm), offscreen glow trails, wind, finale, and palettes
  (mixed, classic, patriot).

## 1.0.0 (2026-12-31)

- First release: snow, fireworks, confetti, with opt-in date and key
  triggers. Date triggers repeat on an hourly window with a per-tab session
  gate (added the same day as the first commit; the gate came out in 1.3.0).
