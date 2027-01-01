import type { DisclosureCandidate } from "./disclosure.js";

// Equal scores get a deterministic, dispersed tie order instead of preferring
// the entire early history on unscored data.
function tie(i: number) {
  return Math.imul(i + 1, 0x9e3779b1) >>> 0;
}
export function prominence(points: readonly DisclosureCandidate[]) {
  const indices = Array.from(points.keys());
  const higher = (a: number, b: number) =>
    points[b]!.priority - points[a]!.priority || tie(b) - tie(a);
  const distance = points.map(() => Infinity);
  function scan(indices: number[]) {
    const stack: number[] = [];
    for (const i of indices) {
      while (stack.length && higher(i, stack.at(-1)!) < 0) stack.pop();
      if (stack.length) {
        const delta = points[i]!.start - points[stack.at(-1)!]!.start;
        distance[i] = Math.min(distance[i]!, Math.abs(Number(delta)));
      }
      stack.push(i);
    }
  }
  scan(indices);
  scan(indices.toReversed());
  return indices.sort((a, b) => distance[b]! - distance[a]! || higher(a, b));
}
