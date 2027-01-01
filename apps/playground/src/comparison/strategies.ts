import type { DisclosureCandidate, DisclosureStrategy } from "@memoria/core";
import { stationPolicy } from "../continuous/policy";

type Assign = DisclosureStrategy["assignLevels"];
const initial = 10;

// Probe decreasing distances. A new winner can displace several lower-priority
// neighbors, so the number of winners isn't necessarily monotone in distance.
export const contentDriven: Assign = (points, select) => {
  const levels = points.map(() => 0);
  if (points.length <= initial) return levels;
  let retained = new Set<number>();
  let distance = points.at(-1)!.start - points[0]!.start;
  let level = 0;
  while (retained.size < points.length) {
    const target = Math.min(points.length, Math.max(initial, 2 * retained.size));
    let best: Set<number> | undefined;
    let chosen = 0n;
    for (let d = target === points.length ? 0n : distance; ; d = (d * 3n) / 4n) {
      const trial = select(d, retained);
      if (
        trial.size > retained.size &&
        (!best || Math.abs(trial.size - target) < Math.abs(best.size - target))
      ) {
        best = trial;
        chosen = d;
      }
      if (trial.size >= target || !d) break;
    }
    for (const i of best!) if (!retained.has(i)) levels[i] = level;
    retained = best!;
    distance = (chosen * 3n) / 4n;
    level++;
  }
  return levels;
};

function fromOrder(order: number[]) {
  const levels: number[] = [];
  for (const [i, index] of order.entries())
    levels[index] = Math.max(0, Math.ceil(Math.log2((i + 1) / initial)));
  return levels;
}

export const progressive: Assign = (points) => {
  if (points.length <= initial) return points.map(() => 0);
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
  return fromOrder(order);
};

// Equal scores get a deterministic, dispersed tie order instead of preferring
// the entire early history on unscored data.
function tie(i: number) {
  return Math.imul(i + 1, 0x9e3779b1) >>> 0;
}
export const prominence: Assign = (points: readonly DisclosureCandidate[]) => {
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
  return fromOrder(indices.sort((a, b) => distance[b]! - distance[a]! || higher(a, b)));
};

export const strategies = [
  {
    name: "Original",
    color: "#17675f",
    policy: stationPolicy,
    description:
      "Fixed separation steps from 100 years to zero, just like the continuous playground.",
  },
  {
    name: "Content-driven",
    color: "#305da5",
    policy: { version: "content-1", assignLevels: contentDriven },
    description:
      "Greedy separation tries shorter distances until it reaches the target, keeping the closest count sampled.",
  },
  {
    name: "Progressive",
    color: "#99521d",
    policy: { version: "progressive-1", assignLevels: progressive },
    description:
      "Starts with the strongest event. Each new choice balances priority and distance from the nearest revealed start.",
  },
  {
    name: "Prominence",
    color: "#785297",
    policy: { version: "prominence-1", assignLevels: prominence },
    description:
      "Reveals candidates farthest from a higher-priority neighbor first. Equal scores use a fixed, dispersed tie order.",
  },
] as const;
