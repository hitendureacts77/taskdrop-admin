/**
 * Putting a saved reply into the help-request reply box (E7). Pure, so it is unit-tested.
 * The text goes where the cursor is (replacing any selection), on its own line when there is already text before it,
 * and the result never grows past `max`.
 */
export function insertReply(current: string, reply: string, start: number, end: number, max: number): { text: string; caret: number } {
  const from = Math.max(0, Math.min(start, current.length));
  const to = Math.max(from, Math.min(end, current.length));
  const before = current.slice(0, from);
  const after = current.slice(to);
  const gap = before && !before.endsWith('\n') ? '\n' : '';
  const room = Math.max(0, max - before.length - after.length - gap.length);
  const piece = room ? gap + reply.slice(0, room) : '';
  return { text: (before + piece + after).slice(0, max), caret: Math.min(max, before.length + piece.length) };
}
