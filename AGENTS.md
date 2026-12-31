# Iron Front development rules
Edit native ESM source in src/, never generated HTML. Use classes, encapsulation and composition. Build with npm run build; run npm test before release. Keep standalone offline HTML, no runtime external dependencies. Preserve original baseline; intentional gameplay changes require new version and targeted regression tests. Use fixed seeds for headless comparisons; report actual results and limitations. Do not approve 2.5.0 without final validation.

GitHub is the canonical project record. Read PROJECT_STATE.md and ROADMAP.md before work. Update state and changelog with every release. Do not overwrite the live index.html with an older source build. The 2.4.84 HTML patch is now in shell/before.html. Verify the generated build before publishing. Never claim tests or deployment succeeded without verification. Keep personal information and secrets out of this public repository.

Post-2.5.0: group related fixes, use targeted regressions and fixed-seed comparisons, validate a development branch before moving main, and minimize public microversions. Do not treat tuning experiments as releases.
