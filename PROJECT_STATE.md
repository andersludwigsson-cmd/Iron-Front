# Iron Front 2.4.80 — restored ESM development baseline
49 native ESM modules reconstructed from original standalone HTML. Dependency-free Node bundler supports the recovered named import/export convention and manifest order. No gameplay changes. Original source formatting, tooling and 483 historical tests are not recoverable exactly from HTML.

## Workflow
Node 22: `npm run build`, `npm test`. No npm dependencies. Browser smoke: `python tools/browser_smoke.py` (optional Playwright and Chromium). Original baseline remains in original/. Byte parity test intentionally detects any changes to baseline; update release testing explicitly when introducing a new version, retaining original reference.

## Verified
61/61 Node tests: original hash, exact HTML rebuild, bundle syntax, 49 native module imports, nine seeded 180-second FFA comparisons against original bundled engine (easy/normal/hard across fracture/drylands/twin). Compared elapsed time, credits, entities, match stats and events. Chromium offline desktop and mobile smoke both passed (load, title, test hook, no page errors during startup). Not physical iPhone or Safari validation; not full match balance validation. Historical 483-test suite not restored.

## Next
Add targeted gameplay regressions and validate tactical stability, economic raids, FFA difficulty and physical iPhone. 2.5.0 not approved.

## Tactical validation extension
12 additional targeted tests (73 total): single-fighter FFA local raid, main-wave order preservation, safe continuation, allied/eliminated/unseen target exclusion, wounded/micro fighter exclusion, turret coverage, cancellation on home threat/contact loss/deadline, and wave role transfer versus casualties. All passed, including original 61 tests. Fixtures exercise planner contracts, not full combat damage or physical devices. No gameplay changes; version remains 2.4.80. Next: longer seeded FFA balance and actual raid damage validation.

## Long FFA validation — seed 123456, Fracture Basin
Three symmetric four-CPU matches completed naturally (Easy 472.5 s, Normal 575.9 s, Hard 458.3 s). Raw JSON in reports/. Total harvester damage 79.2 / 1006.39 / 161.7; zero harvester kills in each. Economic raid damage 79 / 286 / 162. Hard total building damage 38120 versus Normal 37257. One seed per difficulty, not evidence of human-vs-CPU difficulty ordering. Headless tick p95 6.29 / 11.41 / 15.54 ms; maxima 84.39 / 162.96 / 235.01 ms; not physical-device performance. No gameplay changes. Next: replicate with other seeds and inspect raid opportunity rejection before changing policy. 2.5.0 remains unapproved.

## 2.4.81 candidate
Hard-only local flank interception now allows a healthy slow fighter to shoot a visible worker already within firing range, without requiring positive pursuit speed. Existing safety, cooldown, alliance and main-wave constraints remain. Three targeted tests added (15/15 tactical tests passed). Build and module checks passed; long match validation and physical iPhone remain pending. Historical reports refer to 2.4.80. Original archive retained as baseline. Full parity tests remain historical comparisons and are not an acceptance criterion for changed Hard behavior.

## 2.4.82 — Lobby fullscreen
Added FULLSCREEN / EXIT FULLSCREEN immediately above DEPLOY FORCES. Uses standard or WebKit Fullscreen API, updates on fullscreen change, preserves match settings and reports unsupported/blocked browsers. No simulation changes except diagnostic version. 67 targeted Node tests passed; nine long historical parity tests not rerun. Chromium desktop and mobile emulation passed enter/exit, settings preservation and unsupported API checks via tools/fullscreen_smoke.py using set_content (file navigation blocked by environment). Physical iPhone Safari not verified.

## 2.4.83 — investment retry backoff
Live policies now apply the existing six-second abandoned-investment backoff to unit investments as well as buildings, preventing immediate reselection after superseded/ineligible cancellation. Historical explicit revisions unchanged. Two regression tests added; 78/78 tests passed including nine seeded 180-second historical parity scenarios. Full-match impact, difficulty ordering, raid effectiveness and physical iPhone remain unverified. No tactical or raid changes. 2.5.0 not approved.

## 2.4.84 — GitHub Pages and iOS safe area
Live deployment entry point: index.html. Commit 22ede9dc583b0d7f8305d037d63cfed9b2514539 adds safe-area CSS for setup and game side margins, updates diagnostic version. Physical iPhone and live deployment not yet verified. This patch was applied directly to bundled HTML; source synchronization is pending. GitHub is now the canonical project record. Historical test results above are carried forward from prior project documentation, not rerun during migration.

## GitHub source migration
49 native ESM modules recovered directly from published 2.4.84, including safe-area CSS in shell/before.html. Exact text roundtrip verified before commit 6c0fed85b6decf6c48c770c38b19e3434934dec6. Build script, manifest, package.json and baseline tests now present. Node test execution on GitHub not yet verified. Original archive tactical tests, historical baseline and reports remain to import; no gameplay changes.

## 2.4.85
Standalone lobby fills fixed viewport inside safe-area insets, removes redundant fullscreen control and status message in installed mode. Source and published HTML updated together. Physical iPhone and CI verification pending. No AI changes.

## 2.4.86
Removed lobby fullscreen button, status and event handlers in all modes at user request. Standalone safe-area layout retained. CI and device verification pending.

## 2.4.87
Visible lobby version and cache-bypassing version.json checks on launch/resume and every minute while lobby visible. No reload during matches; offline failures ignored. Existing stale installations must load this build once. Update version.json and embedded version on each release. Device and CI verification pending.

## 2.4.88
Apply full safe-viewport flex layout to mobile browsers as well as standalone mode; remove lobby card blur, border and decorative corners on mobile. Physical iPhone screenshot of 2.4.87 confirmed version and button removal but not satisfactory layout. New layout and automatic update behavior not yet device verified.

## 2.4.89
Mobile safe-area padding moved from outer lobby to header/footer; continuous background, decorative grid and redundant top brand strip removed on mobile. iOS system-owned status area may still be composited by OS. Device and CI verification pending.

## 2.4.90
Remove mobile hero eyebrow and decorative pseudo-elements, reduce footer padding to safe inset without additive spacing. Physical device verification pending; OS-owned blur and viewport constraints may remain.

## 2.4.91
Add tap-to-copy viewport diagnostics to lobby version label: screen, visual viewport, safe insets and actual layout rectangles. No speculative layout changes. Device measurements needed before further CSS changes.

## 2.4.92
Device 2.4.91 diagnostics: standalone portrait screen 420x912, viewport 420x844, safe top 68 bottom 34. Experimental guarded lobby height compensation only when viewport deficit equals top inset, unzoomed portrait standalone. Actual visibility and hit testing beyond viewport require device verification; revert if clipped. Correct hero-eyebrow selector. No gameplay changes.

## 2.4.93
Replace experimental screen.height compensation with standalone root 100vh layout and opaque isolated header. Retain black-translucent for this iteration to isolate viewport change and preserve existing installation behavior. Keep viewport diagnostics. WebKit reports 313800 and 301994 are investigation references; workaround effectiveness on device and CI pending.

## 2.4.94
User confirmed 2.4.93 lobby layout perfect on iPhone. Preserve lobby layout; extend standalone root height to match screen, opaque HUD and sidebar, portrait safe-area sizing. Match layout device verification and CI pending.

## 2.4.95
Match screenshot after 2.4.94 showed persistent top blur and bottom gap; running version not visible in match. Match root now uses same absolute positioning as approved lobby; workarea flex fills remainder. Add 12px HUD clearance in portrait to match approved header approach. Device verification pending; no claim that OS blur is resolved. Lobby unchanged.

## 2.4.96
2.4.95 screenshot shows sharp HUD but excess bottom space. Explicit portrait standalone flex geometry for battlefield and bottom sidebar; preserve HUD and lobby. Device verification pending; no claim that viewport gap is eliminated.

## 2.4.97
2.4.96 screenshot still shows bottom gap. Add match geometry capture on exit button before game hides; lobby diagnostic includes lastMatch with computed styles and rectangles. No layout changes pending measurement.

## 2.4.98
2.4.97 device report: inner/visual viewport 912, lobby 844, lastMatch null. Capture visible match periodically and before exit pointerdown; persist snapshot in sessionStorage across reloads. No CSS changes. Device verification pending.

## 2.4.99
2.4.98 device diagnostics: visual viewport and root 912px, game 844px, HUD 124px, battlefield 498px, operations 222px. Standalone match now uses explicit measured visualViewport.height rather than percentage height, with resize/pageshow updates. Expected battlefield 566px and operations bottom 912px at reported geometry. Lobby and HUD unchanged. Device and CI verification pending.

## 2.4.100
Device report reused 2.4.98 snapshot in 2.4.99. Version-specific diagnostic storage, capture errors reported, observe game visibility/style changes, record requested viewport height. No layout changes. Diagnostic script syntax checked; device and CI pending.

## 2.4.101
Centered elimination banner. Paid ready structures may be deployed near surviving friendly buildings without HQ or former tech prerequisite. New construction and unfinished progress still require HQ. AI profiles unchanged. Device and CI validation pending.

## 2.4.102
Easy only: reinforcement interval 32s, batch 3, early expansion 290s, minimum 12s gathering after previous offensive (except incoming threats or counterpressure). Normal/Hard unchanged. Match validation pending.

## 2.4.103
Normal only: reinforcement interval 22s (was 19), early expansion 235s (was 210), offensive gathering recovery 6s using existing Easy gate. Easy and Hard unchanged. Match and CI validation pending.

## 2.4.103 — CI synchronization
CI run 20 passed build and 54/55 tests. Found historical CSS comment mismatch (2.4.85 vs 2.4.86) between shell and published HTML. Synchronized shell comment to published HTML; no gameplay or published file change. Full CI rerun pending.

CI run 21 passed all 55 tests. Added six deterministic symmetric FFA simulations (three difficulties, two seeds, 600 simulated seconds maximum), entity finite-value checks and timing telemetry. These are CPU-only smoke tests, not human win-rate calibration. Results pending.

## Match validation results
Six of six jobs passed; five matches completed, one reached the 600s cap. Observed Easy < Normal < Hard aggregate combat activity. Freeze general AI tuning pending concrete defects. See reports/release-validation-2.4.103.md. Human Normal balance and device performance remain unverified; 2.5.0 not yet approved.

Final map validation: 12 symmetric FFA runs on Iron Flats and Twin Crossing, two seeds per difficulty and map, same 600s cap. No gameplay changes. Results pending.

## 2.5.0 release
User approved release after final review. Gameplay frozen at 2.4.103; version metadata only. Pre-release CI 55/55; 18/18 match jobs passed across three maps and difficulties, 11 matches ended and seven reached the 600s cap. Remaining limitations: isolated slow ticks, no comprehensive physical-device or landscape validation, human Normal calibration and historical tactical tests not fully verified. These are deferred, not claimed complete. Release CI and Pages deployment pending.

## 2.5.1 — player command consistency
Unified desktop and mobile Select Army behavior. Excludes harvesters, MCVs and dead units; clears conflicting placement/rally/order modes. 2.5.0 CI run 25 passed. No AI changes. New CI and manual UI validation pending.

## 2.5.2 — coordinated tactical recovery (development candidate)
Confirmed silent 400-event truncation; retain latest 4000 with explicit dropped count. Bound each allied relief mission independently, release expired orders, protect guard/attack/regroup/recon assignments and preserve an offensive reserve. Coalition eligibility excludes detached rosters; late support uses the live allied committed objective, eliminated targets are rejected and a single ready partner cannot repeatedly restart the planning deadline. Unassigned distant reserves can stage during local alarms. No resource, combat-stat or difficulty-profile changes. Targeted tests added; CI and comparative matches pending. Keep main at 2.5.1 until validation.
