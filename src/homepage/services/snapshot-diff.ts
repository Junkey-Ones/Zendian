type Line = { kind: "same" | "added" | "removed"; text: string };
export interface SnapshotDiff {
  added: number;
  removed: number;
  preview: Line[];
  truncated: boolean;
  approximate: boolean;
}

const MAX_LINES = 50000;
const MAX_CHARS = 1024 * 1024;
const MAX_EDITS = 256;
const MAX_PREVIEW = 240;
const CONTEXT = 3;

interface Edit {
  x: number;
  y: number;
  kind: "added" | "removed";
  previous?: Edit;
}

// Myers frontier. Share prior edits across diagonals and skip unchanged runs.
// Bound both the frontier depth and the work spent comparing repeated lines.
function findEdits(a: string[], b: string[]): Edit[] | null {
  if (Math.abs(a.length - b.length) > MAX_EDITS) return null;
  const frontier = new Map<number, { x: number; last?: Edit }>();
  let budget = 400000;
  for (let depth = 0; depth <= MAX_EDITS; depth++) {
    for (let k = -depth; k <= depth; k += 2) {
      const left = frontier.get(k - 1);
      const above = frontier.get(k + 1);
      let x = 0;
      let last: Edit | undefined;
      if (above && (!left || left.x < above.x)) {
        x = above.x;
        last = { x, y: x - k - 1, kind: "added", previous: above.last };
      } else if (left) {
        x = left.x + 1;
        last = { x: x - 1, y: x - k, kind: "removed", previous: left.last };
      }
      let y = x - k;
      while (x < a.length && y < b.length && a[x] === b[y]) {
        if (--budget < 0) return null;
        x++;
        y++;
      }
      if (x === a.length && y === b.length) {
        const edits: Edit[] = [];
        for (let edit = last; edit; edit = edit.previous) edits.push(edit);
        return edits.reverse();
      }
      frontier.set(k, { x, last });
    }
  }
  return null;
}

export function compareSnapshotLines(before: string, after: string): SnapshotDiff {
  const result: SnapshotDiff = { added: 0, removed: 0, preview: [], truncated: false, approximate: false };
  if (before === after) return result;
  const split = (text: string) => text ? text.slice(0, MAX_CHARS).split(/\r?\n/, MAX_LINES + 1) : [];
  const a = split(before);
  const b = split(after);
  const limited = before.length > MAX_CHARS || after.length > MAX_CHARS || a.length > MAX_LINES || b.length > MAX_LINES;
  let start = 0;
  let endA = a.length;
  let endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (start < endA && start < endB && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  function emit(kind: Line["kind"], text: string) {
    if (result.preview.length >= MAX_PREVIEW) {
      result.truncated = true;
      return;
    }
    if (text.length > 1000) {
      result.truncated = true;
      text = text.slice(0, 1000) + "…";
    }
    result.preview.push({ kind, text });
  }
  const context = (from: number, to: number) => {
    for (let i = from; i < to; i++) emit("same", a[i]);
  };
  const edits = limited ? null : findEdits(a.slice(start, endA), b.slice(start, endB));
  if (!edits) {
    result.removed = endA - start;
    result.added = endB - start;
    result.approximate = limited || (result.removed > 0 && result.added > 0);
    result.truncated = true;
    for (const line of a.slice(start, Math.min(endA, start + MAX_PREVIEW / 2))) emit("removed", line);
    for (const line of b.slice(start, Math.min(endB, start + MAX_PREVIEW / 2))) emit("added", line);
    return result;
  }
  if (!edits.length) return result;
  let cursor = Math.max(0, start - CONTEXT);
  for (const edit of edits) {
    const x = start + edit.x;
    if (x - cursor > 2 * CONTEXT) {
      context(cursor, cursor + CONTEXT);
      emit("same", "…");
      cursor = x - CONTEXT;
    }
    context(cursor, x);
    result[edit.kind]++;
    emit(edit.kind, edit.kind === "removed" ? a[x] : b[start + edit.y]);
    cursor = edit.kind === "removed" ? x + 1 : x;
  }
  context(cursor, Math.min(cursor + CONTEXT, a.length));
  return result;
}
