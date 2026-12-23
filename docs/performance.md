# Static timeline performance

Measurements for [viewport selection](https://github.com/GenaroVS/Memoria/issues/1),
[overview resolution changes](https://github.com/GenaroVS/Memoria/issues/2) and
[snapshot memory](https://github.com/GenaroVS/Memoria/issues/3).
Arrows in the first three tables show commit `a14a4e8` → this change.

## Reproduction

Use Node 24.22.3 and pnpm 11.25.0 on Linux. Run the following in each checkout,
copying `apps/verification/src/profile.ts` into the baseline checkout first.
The run used two CPU cores and an 8 GiB memory limit on a shared host.

```sh
pnpm install --frozen-lockfile
pnpm --filter @memoria/core build
for n in 100000 1000000; do
  for d in uniform bursty simultaneous overlap dominant; do
    node --max-old-space-size=5500 --expose-gc apps/verification/src/profile.ts "$n" "$d"
  done
done
```

Each line represents one fresh process with seed 42, 80% score coverage and
20 categories. The dominant case uses 10,000 possible categories with about
95% of events in topic-0. The overlap case gives every event a shared end.
Compare the digest for each pair to check the ordered results of detail lookup,
two filtered pages, overviews and viewports. After integrating the newer category
and tag indexes, we reran all five 100k cases and the uniform 1M case.
All six pairs matched.

The viewport budget is 40. Narrow covers the first day of the 20-year generator
window and wide covers the snapshot. Both include every event in the simultaneous
case. Each latency series has three samples in the same process, including the
first call. Nearest-rank p95 is the maximum here. Initialization and peak RSS
are single observations. Other development tasks ran on the host during some
samples. Small differences need more runs to establish a trend.

Overview requests use 64, 65 and 66 buckets, each immediately repeated warm,
then filtered on topic-0. Simultaneous data spans one millisecond, so all three
resolutions collapse to the same bucket. Only its first request is a miss.
The other distributions exercise three distinct misses.

Input is the increase in live JS heap after generation and snapshot is the
additional heap after initialization, with the caller input still live.
Cache is the additional heap after all queries, including runtime bookkeeping.
These checkpoints follow explicit garbage collection. Peak RSS covers the
whole process including generation, initialization, query work and GC.

## Viewport latency in milliseconds

| Events | Distribution | Narrow p50 | Narrow p95 | Wide p50 | Wide p95 |
|---:|---|---:|---:|---:|---:|
| 100k | uniform | 0.717 → 0.388 | 0.929 → 2.1 | 299.8 → 185.6 | 407.9 → 335.0 |
| 100k | bursty | 0.912 → 1.3 | 11.6 → 2.3 | 252.6 → 115.7 | 283.8 → 218.0 |
| 100k | simultaneous | 201.5 → 29.4 | 220.6 → 31.9 | 192.5 → 29.3 | 195.7 → 51.4 |
| 100k | overlap | 0.376 → 0.293 | 1.3 → 1.0 | 331.9 → 233.7 | 407.5 → 248.6 |
| 100k | dominant | 0.459 → 0.328 | 4.6 → 1.4 | 380.9 → 136.5 | 392.0 → 153.6 |
| 1M | uniform | 3.7 → 2.1 | 8.3 → 4.6 | 7542.7 → 2643.4 | 10485.4 → 3538.1 |

## Overview latency in milliseconds

| Events | Distribution | Miss p50 | Warm p50 | Filtered first | Filtered next | Filtered third |
|---:|---|---:|---:|---:|---:|---:|
| 100k | uniform | 138.6 → 1.1 | 0.029 → 0.022 | 11.1 → 29.5 | 18.8 → 1.0 | 4.7 → 0.454 |
| 100k | bursty | 146.4 → 1.7 | 0.067 → 0.028 | 13.6 → 16.1 | 4.8 → 0.594 | 8.6 → 0.531 |
| 100k | simultaneous | 0.126 → 0.050 | 0.006 → 0.013 | 8.1 → 13.3 | 0.013 → 0.156 | 0.027 → 0.046 |
| 100k | overlap | 151.7 → 0.639 | 0.032 → 0.012 | 15.0 → 11.6 | 8.1 → 0.374 | 5.1 → 0.400 |
| 100k | dominant | 164.2 → 0.941 | 0.055 → 0.047 | 104.3 → 92.7 | 46.1 → 56.6 | 54.1 → 50.9 |
| 1M | uniform | 3870.9 → 4.4 | 0.037 → 0.032 | 92.9 → 554.1 | 333.8 → 0.845 | 76.5 → 2.6 |

## Preparation and memory

| Events | Distribution | Init ms | Input B/event | Snapshot B/event | Peak RSS B/event | Peak RSS MiB | Cache KiB |
|---:|---|---:|---:|---:|---:|---:|---:|
| 100k | uniform | 2344.9 → 2285.8 | 473.9 → 473.9 | 1125.7 → 733.8 | 3688.6 → 3756.3 | 351.8 → 358.2 | 167.0 → 256.7 |
| 100k | bursty | 2305.7 → 1828.3 | 473.8 → 473.8 | 1125.6 → 733.6 | 3717.3 → 3755.9 | 354.5 → 358.2 | 149.6 → 255.3 |
| 100k | simultaneous | 1946.8 → 1886.2 | 465.4 → 465.5 | 1126.1 → 734.2 | 4199.4 → 3739.9 | 400.5 → 356.7 | 113.5 → 176.4 |
| 100k | overlap | 2390.8 → 2311.9 | 513.4 → 513.4 | 1094.0 → 702.1 | 3717.6 → 3807.8 | 354.5 → 363.1 | 152.4 → 256.6 |
| 100k | dominant | 2271.0 → 2336.7 | 474.2 → 474.1 | 1126.1 → 737.4 | 3996.6 → 3769.8 | 381.1 → 359.5 | 139.2 → 163.3 |
| 1M | uniform | 33573.1 → 26380.4 | 474.8 → 474.8 | 1116.3 → 724.3 | 2279.6 → 2102.0 | 2174.0 → 2004.6 | 162.5 → 943.9 |

## Earlier million-event comparison

Before integrating the category and tag lookup changes from PR #4, we measured
the same workloads against `0c1ab1b` on another host. These results cover the
original implementation of the optimizations. Compare within each row only.
The same three-sample method and 40-item budget apply.

| Distribution | Narrow p50 ms | Narrow p95 ms | Wide p50 ms | Wide p95 ms | Peak RSS MiB |
|---|---:|---:|---:|---:|---:|
| Uniform | 1.1 → 1.0 | 3.4 → 1.6 | 3975.9 → 1313.0 | 4319.2 → 1338.6 | 2148.2 → 2008.1 |
| Bursty | 7.4 → 9.4 | 12.7 → 108.8 | 4313.4 → 1768.0 | 4426.9 → 1907.4 | 2161.4 → 2008.6 |
| Simultaneous | 1743.3 → 157.0 | 1815.9 → 188.3 | 1770.5 → 195.8 | 1805.6 → 238.2 | 2586.4 → 2028.1 |
| Overlap | 2.6 → 0.920 | 3.7 → 3.7 | 4060.5 → 1580.1 | 4485.3 → 2028.3 | 2185.9 → 2061.4 |
| Dominant | 1.0 → 0.789 | 2.1 → 3.9 | 4276.2 → 1527.5 | 4521.1 → 1573.8 | 2151.4 → 2003.0 |

The bursty narrow window regressed in the mixed workload, including a 109 ms
first call. Two fresh processes ran just that window 20 times after initialization
and GC. Median latency fell from 6.58 to 3.24 ms and nearest-rank p95 from
66.34 to 53.06 ms. The mixed-workload outlier remains unexplained.

## Allocation and selection profiles

In separate 100k uniform runs during the earlier comparison, timing the
original full viewport in stages gave medians of 94 ms for traversal and
collecting rows, 29 ms for binning, 54 ms for scoring and candidate creation,
41 ms for sorting and promotion, and 14 ms for output. The new traversal
streams matches into a worst-first heap. With a budget of 40 it retains at
most 40 candidates and 20 bin summaries. At most one candidate per occupied
bin can be skipped to preserve that bin, so the top 40 suffice even with ties.
Heap use immediately after a wide query minus the pre-query GC checkpoint
was 53–61 MB before and about 6 MB after. GC timing affects these observations.

A V8 heap snapshot with the caller input and baseline provider live showed
about 200k 152-byte array backing stores (30.4 MB) for 100k uniform events.
Sharing frozen singleton category and tag lists within the provider eliminates
repeated array headers and excess capacity. Multi-value lists keep their order
and duplicates. Rows store just the event and two BigInt bounds.

Separate forced-GC checkpoints in the 100k uniform build, holding validation
results and the time map live through index creation, measured about 88.8 MB
for validation on both builds. The baseline ID map added 3.7 MB and sorted
rows 8.7 MB. The new combined copy, map and row stage added 18.9 MB, then
released 47.3 MB of temporary state after construction. The interval tree
added about 0.93 MB and filter indexes 11.1–11.2 MB on both builds. The new
sorted end references cost 0.81 MB (about 8 bytes/event). Sorting can increase
initialization time, and reduced retained heap does not guarantee lower peak RSS.

The overview uses two binary searches per bucket. One additional index for
up to 65,536 filtered matches sits alongside four cached results. The first
request pays for ordering the matching starts and ends. Subsequent resolutions
reuse those arrays. Broader filters use a temporary list of matches and an
exact difference-array scan on each cache miss.

On the latest 1M uniform comparison the first filtered request rose from
93 to 554 ms, while the next two resolutions each took under 3 ms. This
tradeoff favors repeated resizing. A single filtered request can be slower.
