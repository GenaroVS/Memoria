import type { DisclosureCandidate } from "./disclosure.js";

// Equal scores get a deterministic, dispersed tie order instead of preferring
// the entire early history on unscored data.
function tie(i: number) {
  return Math.imul(i + 1, 0x9e3779b1) >>> 0;
}
export function prominence(points: readonly DisclosureCandidate[]) {
  if (!points.length) return [];
  const indices = Array.from(points.keys());
  const higher = (a: number, b: number) =>
    points[b]!.priority - points[a]!.priority || tie(b) - tie(a);
  // A candidate without a stronger neighbor outranks every finite gap.
  const beyondSpan = points.at(-1)!.start - points[0]!.start + 1n;
  const distance = points.map(() => beyondSpan);
  function scan(indices: number[]) {
    const stack: number[] = [];
    for (const i of indices) {
      while (stack.length && higher(i, stack.at(-1)!) < 0) stack.pop();
      if (stack.length) {
        const delta = points[i]!.start - points[stack.at(-1)!]!.start;
        const gap = delta < 0n ? -delta : delta;
        if (gap < distance[i]!) distance[i] = gap;
      }
      stack.push(i);
    }
  }
  scan(indices);
  scan(indices.toReversed());
  return indices.sort((a, b) => Number(distance[b]! - distance[a]!) || higher(a, b));
}
