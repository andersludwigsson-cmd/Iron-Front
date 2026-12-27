# Release validation — 2.4.103

CI run 22: success. Match validation run 1 (52121086546): all six jobs successful.

| Difficulty | Seed | Simulated seconds | Ended | Units produced | Waves | Reinforcements | Damage HP | p95 ms | Max ms |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|
| Easy | 42 | 441.7 | yes | 212 | 20 | 38 | 58093 | 1.86 | 51.42 |
| Easy | 137 | 600 | no | 247 | 26 | 26 | 57436 | 3.60 | 88.96 |
| Normal | 42 | 559.2 | yes | 460 | 36 | 86 | 115093 | 9.43 | 299.46 |
| Normal | 137 | 459.6 | yes | 325 | 24 | 70 | 84716 | 4.66 | 132.32 |
| Hard | 42 | 483.7 | yes | 460 | 45 | 107 | 108756 | 16.70 | 351.00 |
| Hard | 137 | 590.2 | yes | 538 | 51 | 172 | 121443 | 33.81 | 333.95 |

All runs used symmetric CPU-only FFA on Fracture Basin. No finite-state assertion failures. Five completed; Easy seed 137 reached the cap with two factions standing. Totals are not duration-normalized. Observed progression supports freezing general AI tuning, not proof of human difficulty calibration. Runner timings are not device benchmarks; isolated long updates remain. Normal human playtest, other maps, and physical-device regression checks remain unverified. No release approval yet.

Source: https://github.com/andersludwigsson-cmd/Iron-Front/actions/runs/52121086546
