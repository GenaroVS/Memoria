# Disclosure preparation and temporal coverage

Run `pnpm build` and `pnpm verify:disclosure` from the repository root. This is a single local comparison on Node 24.22.3, AMD EPYC 9V74, with a two-CPU container quota. Results depend on hardware, garbage collection and system load.

Both algorithms receive the same memory provider for each case. One warm-up per method precedes seven alternating timed preparations. The table reports median milliseconds for grouping, priority calculation, ranking and indexing. It excludes generation, snapshot validation, classification, paging and rendering. Generated scenarios use seed 42 and the nominal years 1030–2030. Chain, Equal and Skewed use regular starts. The CLI prints all results as CSV.

## Preparation time on uniform data

| Candidates | Progressive ms | Prominence ms |
| ---: | ---: | ---: |
| 100 | 1.354 | 0.269 |
| 1,000 | 22.507 | 4.475 |
| 2,500 | 172.401 | 3.982 |
| 5,000 | 718.535 | 23.838 |

At 5,000 candidates prominence prepared about 30 times faster. The smaller samples illustrate timing noise. These measurements do not establish browser frame rates or a production capacity limit.

## Coverage at rank ten

For each candidate start, find the closest revealed start. Report the largest such distance as a percentage of the total start-to-start span. Smaller is better for temporal coverage. This ignores duration coverage and cluster cards. Shared counts measure how many of the first ten candidates both methods chose. Similar coverage can come from different selections.

| Scenario, 1,000 records | Progressive worst distance | Prominence worst distance | Shared |
| --- | ---: | ---: | ---: |
| Uniform | 8.79% | 10.06% | 7 |
| Bursty | 0.66% | 0.66% | 9 |
| Sparse | <0.01% | <0.01% | 8 |
| Overlap | 8.79% | 10.06% | 7 |
| Deep | 8.79% | 10.06% | 7 |
| Unscored | 6.23% | 7.61% | 0 |
| Dominant | 7.43% | 8.02% | 6 |
| Mixed | 4.75% | 4.75% | 9 |
| Malformed | 8.68% | 10.06% | 8 |
| Chain | 39.44% | 99.10% | 1 |
| Equal | 6.21% | 7.21% | 0 |
| Skewed | 6.21% | 8.21% | 1 |

The simultaneous case has only one candidate and no temporal span. Mixed has 901 candidates after grouping. Malformed retains 900 valid records.

## What to inspect in the playground

- **Chain** increases relevance by 0.001 at each successive start. Every start except the last has an immediately stronger neighbor one step away. Prominence resolves those equal distances by priority and selects only the final ten starts. Progressive also favors the later part of this history, though less severely. This is a reason to test a coverage safeguard before a production rollout.
- **Equal** assigns every event the same score. The deterministic tie order spreads prominence winners across the history. No top-ten winners coincide, even though the worst distances differ by just one percentage point.
- **Skewed** raises only the midpoint event from one to five stars. Both methods pick it first. Their next nine choices differ. For prominence, raising an already dominant score further has no effect when the priority order stays the same.

The timing advantage supports keeping prominence available. The chain result rules out assuming equivalent coverage. Keep the progressive reference and compare multiple seeds and real histories before selecting a production policy.
