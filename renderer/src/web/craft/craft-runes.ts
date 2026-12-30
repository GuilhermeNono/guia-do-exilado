// What is in the sockets of an item copied from the game: the text has the effects, not the names, and sums equal runes into one line. Pure.
import type { CraftSocket } from './craft-types';

const NUMBER = /\d+(?:\.\d+)?/g;
const EFFECT = /(\d+)% increased effect of Socketed (?:Augment )?(?:Items|Augments|Runes)/i;

// "60% increased effect of Socketed Augment Items" on the item makes every augment that much stronger.
export const augmentFactor = (lines: readonly string[]): number => 1 + lines.reduce((n, l) => n + Number(EFFECT.exec(l)?.[1] ?? 0), 0) / 100;

// The game drops the fraction.
export const boosted = (line: string, factor: number): string => (factor === 1 ? line : line.replace(NUMBER, (n) => String(Math.trunc(Number(n) * factor + 1e-6))));

type Sums = Map<string, number[]>;

// The game writes "an additional Arrow" where the data has "1 additional Arrows".
const worded = (line: string): string => line.replace(/\ban additional\b/gi, '1 additional').replace(/(additional [A-Za-z]+?)s?\b/gi, '$1');

function sumLines(lines: readonly string[], into: Sums = new Map()): Sums {
  const out = new Map(into);
  for (const line of lines.map(worded)) {
    const key = line.replace(NUMBER, '#').toLowerCase();
    const values = (line.match(NUMBER) ?? []).map(Number);
    const had = out.get(key);
    out.set(key, had ? had.map((v, i) => v + values[i]) : values);
  }
  return out;
}

const same = (a: Sums, b: Sums): boolean => a.size === b.size && [...a].every(([k, v]) => b.get(k)?.join() === v.join());

// The augments that add up to these lines; null when none does. Of several ways, the one with fewer different runes, then fewer sockets.
export function solveRunes(lines: readonly string[], options: readonly CraftSocket[], sockets: number, factor: number): CraftSocket[] | null {
  const want = sumLines(lines);
  const usable = options
    .map((s) => ({ s, lines: s.en.split('\n').map((l) => boosted(l, factor)) }))
    .filter((o) => [...sumLines(o.lines).keys()].every((k) => want.has(k)));
  let best: CraftSocket[] | null = null;
  let bestCost = Infinity;
  const search = (from: number, used: CraftSocket[], sums: Sums): void => {
    if (used.length && same(sums, want)) {
      const cost = new Set(used).size * 100 + used.length;
      if (cost < bestCost) [best, bestCost] = [used, cost];
      return;
    }
    if (used.length >= sockets) return;
    for (let i = from; i < usable.length; i++) {
      const { s } = usable[i];
      if (s.limit && used.some((u) => u.limit === s.limit)) continue;
      const next = sumLines(usable[i].lines, sums);
      // Past the printed value: more runes only add to it.
      if ([...next].some(([k, v]) => v.some((x, j) => x > want.get(k)![j]))) continue;
      search(i, [...used, s], next);
    }
  };
  search(0, [], new Map());
  return best;
}
