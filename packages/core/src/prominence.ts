import type { DisclosureCandidate } from "./disclosure.js";

export const defaultPriorityGap = 0.05;

// Disperse otherwise equal candidates instead of preferring the earliest dates.
function tie(i: number) {
  return Math.imul(i + 1, 0x9e3779b1) >>> 0;
}
export function prominence(
  points: readonly DisclosureCandidate[],
  minimumGap = defaultPriorityGap,
) {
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
      // Priorities decrease toward the nearest start. Keep closer near-ties
      // on the stack because they can still suppress a later, weaker event.
      let count = stack.length;
      if (minimumGap > 0) {
        const priority = points[i]!.priority;
        const cutoff = priority + minimumGap;
        let lo = 0;
        while (lo < count) {
          const mid = (lo + count) >>> 1;
          const other = points[stack[mid]!]!.priority;
          if (other > priority && other >= cutoff) lo = mid + 1;
          else count = mid;
        }
      }
      if (count) {
        const delta = points[i]!.start - points[stack[count - 1]!]!.start;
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
