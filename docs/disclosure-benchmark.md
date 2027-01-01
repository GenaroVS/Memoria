# Disclosure preparation and temporal coverage

Run `pnpm build` and `pnpm verify:disclosure` from the repository root. This is a single local comparison on Node 24.22.3, AMD EPYC 9V74, with a two-CPU container quota. Results depend on hardware, garbage collection and system load.

Both algorithms receive the same memory provider for each case. One warm-up per method precedes seven alternating timed preparations. The table reports median milliseconds for grouping, priority calculation, ranking and indexing. It excludes generation, snapshot validation, classification, paging and rendering. Generated scenarios use seed 42 and the nominal years 1030–2030. Chain, Equal and Skewed use regular starts. The CLI prints all results as CSV.

## Effect of the priority gap

Run `pnpm verify:disclosure --gaps` to compare local prominence at zero and 0.05 on the same 1,000 records per run. For every start, find the nearest of the first ten revealed starts. The worst distance is the largest of those distances as a percentage of the full start-to-start span. Smaller means better temporal coverage. This measure ignores durations, cluster cards and the value of the selected events.

The table averages seeds 1–20 for variable fixtures. Chain, Equal and Skewed are fixed and run once. Replacements count changes in membership among the first ten, ignoring changes in order.

| Scenario | Worst distance at 0 | Worst distance at 0.05 | Mean replacements |
| --- | ---: | ---: | ---: |
| Uniform | 8.47% | 9.66% | 1.60 |
| Bursty | 0.64% | 2.65% | 1.65 |
| Sparse | 0.00% | 0.00% | 1.25 |
| Simultaneous | 0.00% | 0.00% | 0.00 |
| Overlap | 8.47% | 9.66% | 1.60 |
| Deep | 8.47% | 9.66% | 1.60 |
| Unscored | 7.48% | 7.80% | 0.75 |
| Dominant | 8.49% | 9.62% | 1.80 |
| Mixed | 4.85% | 5.23% | 1.45 |
| Malformed | 8.26% | 9.76% | 1.80 |
| Chain | 99.10% | 99.10% | 0.00 |
| Shuffled | 9.33% | 16.78% | 3.50 |
| Equal | 7.21% | 7.21% | 0.00 |
| Skewed | 8.21% | 24.82% | 9.00 |

**Chain and Shuffled** have identical dates and relevance values. Chain assigns those values in increasing order. Shuffled permutes them with a seeded shuffle. The last ten starts still win on Chain because all ten are within 0.05 of the maximum and priority breaks the resulting distance ties. Shuffling removes that systematic preference for recent dates. It also shows that a positive gap can reduce coverage even without a trend.

**Skewed** makes the central event the only qualifying neighbor for every other event. It wins first, then the farthest starts at both ends win. **Equal** has no qualifying neighbors and falls back to deterministic dispersed ordering. **Simultaneous** has one candidate and no temporal span. Sparse distances round to zero.

The gap prevents small score differences from suppressing nearby events. Its effect on temporal coverage is a tradeoff. Keep 0.05 provisional pending evaluation on real histories.

## Progressive and prominence at the default gap

The timings below were collected alongside other verification tasks. Use them only as a local sample.

| Uniform candidates | Progressive ms | Prominence ms |
| ---: | ---: | ---: |
| 100 | 8.064 | 0.689 |
| 1,000 | 112.541 | 5.026 |
| 2,500 | 1360.986 | 9.250 |
| 5,000 | 5990.727 | 25.465 |

Shared counts how many of the first ten candidates both algorithms chose. The coverage figures use seed 42.

| Scenario, 1,000 records | Progressive worst distance | Prominence worst distance | Shared |
| --- | ---: | ---: | ---: |
| Uniform | 8.79% | 9.85% | 8 |
| Bursty | 0.66% | 0.66% | 9 |
| Sparse | 0.00% | 0.00% | 8 |
| Simultaneous | 0.00% | 0.00% | 1 |
| Overlap | 8.79% | 9.85% | 8 |
| Deep | 8.79% | 9.85% | 8 |
| Unscored | 6.23% | 7.62% | 0 |
| Dominant | 7.43% | 9.07% | 7 |
| Mixed | 4.75% | 4.75% | 9 |
| Malformed | 8.68% | 9.85% | 8 |
| Chain | 39.44% | 99.10% | 1 |
| Shuffled | 8.41% | 11.01% | 3 |
| Equal | 6.21% | 7.21% | 0 |
| Skewed | 6.21% | 24.82% | 3 |
