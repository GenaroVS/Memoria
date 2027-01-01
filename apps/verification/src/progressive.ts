import type { DisclosureCandidate } from "@memoria/core";

/** Quadratic reference for comparison against local prominence. */
export function progressive(points: readonly DisclosureCandidate[]) {
  if (!points.length) return [];
  const times = points.map((p) => p.start);
  const gaps = times
    .slice(1)
    .map((t, i) => t - times[i]!)
    .filter((d) => d > 0n)
    .sort((a, b) => Number(a - b));
  const median = Number(gaps[Math.floor(gaps.length / 2)] ?? 1n);
  const order: number[] = [];
  const nearest = Array<bigint>(points.length).fill(times.at(-1)! - times[0]!);
  while (order.length < points.length) {
    let winner = -1,
      best = -1;
    for (let i = 0; i < points.length; i++) {
      const d = nearest[i]!;
      if (d < 0n) continue;
      const priority = points[i]!.priority;
      const utility = order.length ? (1 + priority) * Math.log1p(Number(d) / median) : priority;
      // For equal priorities utility increases strictly with exact distance.
      if (
        utility > best ||
        (utility === best && priority === points[winner]!.priority && d > nearest[winner]!)
      ) {
        best = utility;
        winner = i;
      }
    }
    order.push(winner);
    nearest[winner] = -1n;
    for (let i = 0; i < points.length; i++) {
      if (nearest[i]! < 0n) continue;
      const delta = times[i]! - times[winner]!;
      const gap = delta < 0n ? -delta : delta;
      if (gap < nearest[i]!) nearest[i] = gap;
    }
  }
  return order;
}
