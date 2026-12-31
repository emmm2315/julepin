import { sum, type Line } from "./shared";

// Keep the immediate preview in step with distribute() in billing.go.
// An incomplete quantity row previews the assigned portion only and never
// uses up another row's turn. Each recomputation starts at the first row.
export function allocateLines(lines: Line[], extraTo: number): number[][] {
  const turns = new Map<string, number>();
  const offset = Math.max(0, extraTo - 1);
  return lines.map(({ Weights: w, Units, Qty, Amount }) => {
    const assigned = sum(w),
      total = Units ? Qty : assigned;
    if (!total) return w.map(() => 0);
    const out = w.map((v) => Math.floor((Amount * v) / total));
    const rem = (i: number) => (Amount * w[i]) % total;
    const ids = w
      .map((_, i) => (i + offset) % w.length)
      .sort((a, b) => rem(b) - rem(a));
    let left = Math.round((Amount * assigned) / total) - sum(out);
    for (let first = 0; left > 0;) {
      let end = first + 1;
      while (end < ids.length && rem(ids[end]) === rem(ids[first])) end++;
      const group = ids.slice(first, end);
      const count = Math.min(left, group.length);
      let start = 0;
      if (!extraTo && assigned === total && count < group.length) {
        const key = group.join(",");
        start = turns.get(key) ?? 0;
        turns.set(key, (start + count) % group.length);
      }
      for (let i = 0; i < count; i++) out[group[(start + i) % group.length]]++;
      left -= count;
      first = end;
    }
    return out;
  });
}
