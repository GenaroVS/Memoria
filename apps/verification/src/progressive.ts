import type { DisclosureCandidate } from "@memoria/core";

/** Quadratic reference for comparison against local prominence. */
export function progressive(points: readonly DisclosureCandidate[]) {
  if (!points.length) return [];
  const origin = points[0]!.start;
  const times = points.map((p) => Number(p.start - origin));
  const gaps = times
    .slice(1)
    .map((t, i) => t - times[i]!)
    .filter((d) => d > 0)
    .sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)] ?? 1;
  const order: number[] = [];
  const nearest = new Float64Array(points.length).fill(Infinity);
  while (order.length < points.length) {
    let winner = -1,
      best = -1;
    for (let i = 0; i < points.length; i++) {
      const d = nearest[i]!;
      if (d < 0) continue;
      const priority = points[i]!.priority;
      const utility = order.length ? (1 + priority) * Math.log1p(d / median) : priority;
      if (utility > best) {
        best = utility;
        winner = i;
      }
    }
    order.push(winner);
    nearest[winner] = -1;
    for (let i = 0; i < points.length; i++)
      nearest[i] = Math.min(nearest[i]!, Math.abs(times[i]! - times[winner]!));
  }
  return order;
}
