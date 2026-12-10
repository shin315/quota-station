// SPDX-FileCopyrightText: 2026 Shin315
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { rowChips } from './rowStatus';
import type { ChipView } from './view';

const stale: ChipView = { t: 'cập nhật 8 giờ trước', k: 'stale' };
const verify: ChipView = { t: 'cần xác minh', k: 'warn', title: 'Google yêu cầu xác minh tài khoản này.' };
const paused: ChipView = { t: 'nghỉ tự chuyển', k: '', title: 'Tự chuyển không chuyển sang tài khoản này.' };
const refused: ChipView = { t: 'lỗi đọc dữ liệu', k: 'bad', title: 'lỗi đọc dữ liệu: Google từ chối. Giữ số cũ.' };

describe('a table row’s state chip', () => {
  it('leaves no chip, or one with nothing more to say, as it is', () => {
    expect(rowChips([])).toEqual([]);
    expect(rowChips([stale])).toEqual([stale]);
  });

  it('shows the most pressing chip first, then how many more, with every story on hover', () => {
    const [lead, rest, ...none] = rowChips([stale, paused, verify]);
    expect(none).toEqual([]);
    expect(lead.t).toBe('cần xác minh');
    expect(lead.k).toBe('warn');
    const lines = [
      'cần xác minh: Google yêu cầu xác minh tài khoản này.',
      'nghỉ tự chuyển: Tự chuyển không chuyển sang tài khoản này.',
      'cập nhật 8 giờ trước',
    ];
    expect(lead.title!.split('\n')).toEqual(lines);
    // "+2" opens the same lines, for the keyboard.
    expect(rest).toEqual({ t: '+2', k: '', title: lead.title, lines });
    expect(lead.lines).toBeUndefined();
  });

  it('a refusal comes before a warning, and a story that already names its chip is not said twice', () => {
    const [lead] = rowChips([verify, refused]);
    expect(lead.t).toBe('lỗi đọc dữ liệu');
    expect(lead.title!.split('\n')[0]).toBe('lỗi đọc dữ liệu: Google từ chối. Giữ số cũ.');
  });

  it('a lone chip with a story keeps it on hover', () => {
    expect(rowChips([verify])).toEqual([{ ...verify, title: 'cần xác minh: Google yêu cầu xác minh tài khoản này.' }]);
  });
});
