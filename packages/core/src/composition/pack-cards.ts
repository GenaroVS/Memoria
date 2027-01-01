import type { Size, createScale } from "../geometry.js";
import type { PlacementInput } from "./compose-interval.js";

type Choice = { id: string; anchor: number; index: number; side: number; at: number; size: Size };
type Plan = { ends: number[]; choices: Choice[]; score: number; prior: number; order: bigint };
function compare(a: Plan, b: Plan) {
  return (
    b.choices.length - a.choices.length ||
    b.score - a.score ||
    b.prior - a.prior ||
    (a.order > b.order ? -1 : a.order < b.order ? 1 : 0)
  );
}
// Keep only plans that improve the objective or leave more room on a lane.
function frontier(plans: Plan[]) {
  plans.sort(compare);
  // Prefix minima over first-lane coordinates answer two-lane dominance
  // queries in logarithmic time. Plans are already in preference order.
  const coordinates = [...new Set(plans.map((p) => p.ends[0]!))].sort((a, b) => a - b);
  const ranks = new Map(coordinates.map((x, i) => [x, i + 1]));
  const best = new Float64Array(coordinates.length + 1).fill(Infinity);
  const result: Plan[] = [];
  for (const p of plans) {
    const rank = ranks.get(p.ends[0]!)!;
    const second = p.ends[1] ?? 0;
    let minimum = Infinity;
    for (let j = rank; j > 0; j -= j & -j) minimum = Math.min(minimum, best[j]!);
    if (minimum <= second) continue;
    result.push(p);
    for (let j = rank; j < best.length; j += j & -j) best[j] = Math.min(best[j]!, second);
  }
  return result;
}

interface Candidate {
  index: number;
  start: bigint;
  score: number;
  event: { id: string };
}

export function createCardPacker(input: PlacementInput, candidates: readonly Candidate[]) {
  const { frame: f, sizes } = input;
  const { length, gap, vertical } = f;
  const along = (s: Size) => (vertical ? s.height : s.width);
  const across = (s: Size) => (vertical ? s.width : s.height);
  return function pack(
    scale: ReturnType<typeof createScale>,
    locked?: Set<number>,
    expanded = new Set<number>(),
  ) {
    let plans: Plan[] = [
      { ends: f.sides.map(() => 0), choices: [], score: 0, prior: 0, order: 0n },
    ];
    for (const [i, r] of candidates.entries()) {
      if (locked && !locked.has(r.index)) continue;
      const size = expanded.has(r.index)
        ? sizes![r.index]!.expanded!
        : (sizes?.[r.index]?.compact ?? f.compact);
      const span = along(size),
        anchor = scale.project(r.start);
      const next: Plan[] = locked ? [] : [...plans];
      if (across(size) <= f.lane && span > 0)
        for (const p of plans)
          for (let k = 0; k < f.sides.length; k++) {
            const lane = (k + i) % f.sides.length;
            // A leader may displace a card by at most one card length from its center.
            const at = Math.max(p.ends[lane]!, anchor - 1.5 * span);
            if (at + span > length || at > anchor + span / 2) continue;
            const ends = p.ends.slice();
            ends[lane] = at + span + gap;
            next.push({
              ends,
              choices: [
                ...p.choices,
                { id: r.event.id, anchor, index: r.index, side: f.sides[lane]!, at, size },
              ],
              score: p.score + r.score,
              prior: p.prior + Number(input.previous?.includes(r.event.id) ?? false),
              order: p.order | (1n << BigInt(candidates.length - i)),
            });
          }
      plans = frontier(next);
      if (!plans.length) return;
    }
    return plans[0];
  };
}
