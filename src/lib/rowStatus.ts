// SPDX-FileCopyrightText: 2026 Shin315
// SPDX-License-Identifier: MIT

// An account row's state in the main window's tables, as one short chip
// beside its name: the most pressing of its chips ("cần xác minh" before
// "nghỉ tự chuyển", both before "cập nhật 8 giờ trước"), and "+N" for the
// rest. Hovering either shows every chip's whole story, one per line, and
// "+N" is a button that opens them too, for the keyboard; so the row never
// needs a button or a second chip line to say what is wrong.

import type { ChipView } from './view';

/** What comes first: a refusal, a warning, what the app is doing, a plain state, and only then how old the numbers are. */
const RANK: Record<ChipView['k'], number> = { bad: 5, warn: 4, info: 3, '': 2, stale: 1, on: 0, ok: 0, tag: 0 };

/** One chip's line in the hover: its words, then its story when the story does not already start with them. */
function line(c: ChipView): string {
  return c.title && !c.title.toLowerCase().startsWith(c.t.toLowerCase()) ? c.t + ': ' + c.title : c.title || c.t;
}

/** The chips a table row shows: none, the lead one, or the lead one and "+N" (which opens); both carry every chip's story. */
export function rowChips(chips: ChipView[]): ChipView[] {
  if (chips.length < 2 && !chips[0]?.title) return chips;
  const ranked = chips.map((c, i) => ({ c, i })).sort((a, b) => RANK[b.c.k] - RANK[a.c.k] || a.i - b.i).map((x) => x.c);
  const lines = ranked.map(line);
  const title = lines.join('\n');
  const lead = { ...ranked[0], title };
  return ranked.length > 1 ? [lead, { t: '+' + (ranked.length - 1), k: '', title, lines }] : [lead];
}
