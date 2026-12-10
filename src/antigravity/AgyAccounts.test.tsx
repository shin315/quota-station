// SPDX-FileCopyrightText: 2026 Shin315
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MainWindowApp } from '../App';
import { fakeApi, fakeEmail, hideNames, type FakeOptions } from '../fixtures/fakeApi';
import { agyAccount, agyFixture, FIXTURE_NOW, fixtureModel } from '../fixtures/models';
import type { Api } from '../lib/api';
import type { AgyAccounts, AgyLogin, Model } from '../lib/model';

async function open(model: Model, options: FakeOptions = {}) {
  const fake = fakeApi(model, 'agy', options);
  for (const name of Object.keys(fake.api) as (keyof Api)[]) vi.spyOn(fake.api, name);
  render(
    <div className="qs app-window">
      <MainWindowApp api={fake.api} clock={() => FIXTURE_NOW} />
    </div>,
  );
  await screen.findByRole('heading', { name: 'Antigravity' });
  return fake;
}

const withAgy = (over: Partial<AgyAccounts>, model: Partial<Model> = {}) =>
  fixtureModel('fresh', { antigravity: agyFixture(over), ...model });

/** An account logged in here, its email sent as Rust sends it while names show. */
const login = (n: number, over: Partial<AgyLogin> = {}) => agyAccount(n, { email: fakeEmail(n), ...over });

// The fresh fixture's Antigravity row lists this app's accounts 1 and 2: their
// logins sit in the account table; any other login is listed under it.
/** An email anywhere in the page; the layout's own `@container` classes are not one. */
const EMAIL = /\w@\w/;
const table = () => screen.getByRole('list', { name: 'Antigravity' });
const row = (name: string) =>
  within(table())
    .getAllByRole('listitem')
    .find((r) => new RegExp('^' + name.replace(/\./g, '\\.') + '[,.]').test(r.getAttribute('aria-label')!))!;
const others = () => screen.getByRole('list', { name: 'Tài khoản đăng nhập trong app' });
const addButton = () => screen.getByRole('button', { name: 'Thêm tài khoản' }) as HTMLButtonElement;
const confirmFor = (name: string) => screen.getByRole('group', { name: 'Đăng xuất ' + name });
/** What a row says, on screen or on hover. */
const said = (el: HTMLElement) => [el.textContent, ...Array.from(el.querySelectorAll('[title]')).map((t) => t.getAttribute('title'))].join(' ');

/** A login's ⋯ menu button: every login in the table has one; "Đăng xuất…" is in it. */
const more = (name: string) => ({ name: 'Thêm thao tác cho ' + name });

/** An account's name while names are hidden. */
let hidden = (n: number) => 'Antigravity ' + n;
hidden = (n: number) => 'Ultra ' + n;

afterEach(cleanup);

describe('Antigravity accounts logged in here', () => {
  it('starts empty, ready to add an account', async () => {
    await open(withAgy({}));
    expect(screen.queryByText('Đăng nhập trong Quota Station')).toBeNull();
    expect(screen.getByText('Chưa có tài khoản nào đăng nhập trong app.')).toBeTruthy();
    expect(within(row('lanpham.ultra')).queryByRole('button', { name: /Đăng xuất/ })).toBeNull();
    expect(addButton().disabled).toBe(false);
  });

  it('a Mac without Antigravity still offers to add an account', async () => {
    await open(fixtureModel('no-antigravity', { antigravity: agyFixture() }));
    expect(screen.getByText('Máy này chưa có Antigravity')).toBeTruthy();
    expect(addButton().disabled).toBe(false);
  });

  it('with no OAuth client it says what to do and cannot add', async () => {
    const fake = await open(withAgy({ client: 'missing' }));
    expect(screen.getByText('Chưa thấy Antigravity trên Mac này')).toBeTruthy();
    expect(screen.getByText(/Cài Antigravity \(app hoặc CLI agy\) rồi mở lại tab này\. Hoặc đặt OAuth client vào file ~\/Library\/Application Support\/com\.shin315\.quota-station\/oauth-client\.json, quyền 600/)).toBeTruthy();
    expect(addButton().disabled).toBe(true);
    fireEvent.click(addButton());
    expect(fake.api.agyLogin).not.toHaveBeenCalled();
    cleanup();
    await open(withAgy({ client: 'unrecognized' }));
    expect(screen.getByText('Chưa nhận ra bản Antigravity này')).toBeTruthy();
    expect(screen.getByText(/Cập nhật Antigravity và Quota Station lên bản mới nhất/)).toBeTruthy();
    expect(addButton().disabled).toBe(true);
  });

  it('with the client found, adding is offered with nothing to set up', async () => {
    await open(withAgy({ client: 'ok' }));
    expect(screen.queryByText(/oauth-client\.json/)).toBeNull();
    expect(addButton().disabled).toBe(false);
  });

  it('a client file others can read, or one still holding placeholders, is refused', async () => {
    await open(withAgy({ client: 'tooOpen' }));
    expect(screen.getByText('oauth-client.json đang để người khác đọc được')).toBeTruthy();
    expect(addButton().disabled).toBe(true);
    cleanup();
    await open(withAgy({ client: 'invalid' }));
    expect(screen.getByText('oauth-client.json chưa đúng')).toBeTruthy();
  });

  it('puts each login in its table row by name, and by number while names are hidden', async () => {
    const accounts = [login(1), login(2)];
    await open(withAgy({ accounts }));
    for (const name of ['lanpham.ultra', 'lan.ultra2']) {
      expect(within(row(name)).getByRole('button', more(name))).toBeTruthy();
      // One button at most: Đăng xuất is in the ⋯ menu.
      expect(within(row(name)).queryByRole('button', { name: /Đăng xuất/ })).toBeNull();
    }
    expect(within(row('lanpham.ultra')).getByRole('button', { name: 'Chuyển sang lanpham.ultra' })).toBeTruthy();
    expect(within(row('lan.ultra2')).getByText('Đang dùng')).toBeTruthy();
    // A login that is fine needs no chip; nothing else is listed under the table.
    expect(screen.queryByText('đã đăng nhập')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Tài khoản đăng nhập trong app' })).toBeNull();
    expect(row('lanpham.ultra').getAttribute('title')).toMatch(/^lanpham\.ultra@example\.com · /);
    cleanup();

    await open(hideNames(withAgy({ accounts })));
    expect(within(row(hidden(1))).getByRole('button', more(hidden(1)))).toBeTruthy();
    expect(within(row(hidden(2))).getByRole('button', more(hidden(2)))).toBeTruthy();
    expect(document.body.innerHTML).not.toMatch(EMAIL);
  });

  it('turning names off in Cài đặt hides them in the table', async () => {
    const fake = await open(withAgy({ accounts: [login(1)] }));
    expect(row('lanpham.ultra')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cài đặt' }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Hiển thị' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('switch', { name: 'Hiện email' }));
    });
    expect(fake.api.setShowNames).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Antigravity' }));
    expect(within(row(hidden(1))).getByRole('button', more(hidden(1)))).toBeTruthy();
    expect(document.body.innerHTML).not.toMatch(EMAIL);
  });

  it('shows the accounts that need a new login or a verification', async () => {
    const fake = await open(
      withAgy({ accounts: [login(1, { status: 'needsLogin' }), login(2, { status: 'needsVerification', verify: true })] }),
    );
    const first = () => row('lanpham.ultra');
    const second = () => row('lan.ultra2');
    expect(within(first()).getByText('cần đăng nhập lại')).toBeTruthy();
    expect(within(second()).getByText('cần xác minh')).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(second()).getByRole('button', { name: 'Mở trang xác minh' }));
    });
    expect(fake.api.agyOpenVerification).toHaveBeenCalledWith('antigravity_fake2');
    expect(screen.queryByText(/trang xác minh cho/)).toBeNull();

    // Logging in again answers it.
    await act(async () => {
      fireEvent.click(within(first()).getByRole('button', { name: 'Đăng nhập lại' }));
    });
    expect(fake.api.agyLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Đang chờ đăng nhập trong trình duyệt/)).toBeTruthy();
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/Dán URL/), { target: { value: 'http://localhost:1/oauth-callback?state=s&code=c' } });
      fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    });
    expect(screen.getByText(/^Đã đăng nhập lại /)).toBeTruthy();
    expect(within(first()).queryByText('cần đăng nhập lại')).toBeNull();
  });

  it('a row that needs a verification has one button and one chip, everything else in its menu', async () => {
    const fake = await open(
      withAgy({ accounts: [login(1, { status: 'needsVerification', verify: true }), login(2)] }, { agySwitch: { busy: null, listed: true, overwritten: null } }),
    );
    const first = () => row('lanpham.ultra');
    // Google's page is the one button: no Chuyển, Kiểm tra lại, Đăng nhập lại or Đăng xuất beside it.
    expect(within(first()).getAllByRole('button').map((b) => b.getAttribute('aria-label') || b.textContent)).toEqual([
      'Xem thêm 1 trạng thái',
      'Mở trang xác minh',
      'Thêm thao tác cho lanpham.ultra',
    ]);
    // The state leads; how old the numbers are is on hover, with Google's ask.
    const chip = within(first()).getByText('cần xác minh');
    expect(chip.getAttribute('title')).toMatch(/^cần xác minh: Google yêu cầu xác minh tài khoản này\. Mở trang xác minh, xong bấm Kiểm tra lại\..*\ncập nhật 25 phút trước$/s);
    expect(within(first()).queryByText(/^cập nhật/)).toBeNull();

    const items = within(await menu('lanpham.ultra')).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Chuyển sang tài khoản này', 'Kiểm tra lại', 'Đăng nhập lại…', 'Tạm dừng tự chuyển…', 'Đăng xuất…']);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Kiểm tra lại' }));
    });
    expect(fake.api.agyRecheck).toHaveBeenCalledWith('antigravity_fake1');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    await choose('lanpham.ultra', 'Chuyển sang tài khoản này');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('the "+1" beside a row’s state is a button that opens every state it stands for', async () => {
    await open(withAgy({ accounts: [login(1, { status: 'needsVerification', verify: true }), login(2)] }));
    const plus = within(row('lanpham.ultra')).getByRole('button', { name: 'Xem thêm 1 trạng thái' });
    expect(plus.textContent).toBe('+1');
    await act(async () => {
      fireEvent.click(plus);
    });
    const lines = Array.from(screen.getByRole('dialog').querySelectorAll('p')).map((p) => p.textContent);
    expect(lines[0]).toMatch(/^cần xác minh: Google yêu cầu xác minh tài khoản này\./);
    expect(lines[1]).toBe('cập nhật 25 phút trước');
  });

  it('a verification page that does not open says so', async () => {
    const fake = await open(withAgy({ accounts: [login(1, { status: 'needsVerification', verify: true })] }));
    vi.mocked(fake.api.agyOpenVerification).mockRejectedValueOnce('noPage');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mở trang xác minh' }));
    });
    expect(screen.getByText('Không còn trang xác minh cho lanpham.ultra')).toBeTruthy();
    vi.mocked(fake.api.agyOpenVerification).mockRejectedValueOnce('browser');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mở trang xác minh' }));
    });
    expect(screen.getByText('Không mở được trình duyệt')).toBeTruthy();
  });

  it('an account waiting on Google offers a new check first, and says what Google asked', async () => {
    const fake = await open(
      withAgy({
        accounts: [
          login(1, { status: 'needsVerification', verify: false, reason: 'VALIDATION_REQUIRED' }),
          login(2, { status: 'needsVerification', verify: false, reason: 'SUBSCRIPTION_REQUIRED' }),
        ],
      }),
    );
    const first = () => row('lanpham.ultra');
    const second = () => row('lan.ultra2');
    // Google sent no page: the row says so and offers no page; its one button is "Kiểm tra lại", and "Đăng nhập lại" is in its menu.
    expect(within(first()).getByText('cần xác minh')).toBeTruthy();
    expect(within(first()).queryByRole('button', { name: 'Đăng nhập lại' })).toBeNull();
    expect(within(first()).queryByRole('button', { name: 'Mở trang xác minh' })).toBeNull();
    expect(within(await menu('lanpham.ultra')).getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      'Chuyển sang tài khoản này',
      'Đăng nhập lại…',
      'Tạm dừng tự chuyển…',
      'Đăng xuất…',
    ]);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(said(first())).toMatch(/không gửi trang xác minh/);
    // A subscription is not a verification.
    expect(within(second()).getByText('cần gói đăng ký')).toBeTruthy();
    expect(within(second()).queryByText('cần xác minh')).toBeNull();
    expect(said(second())).toMatch(/đăng nhập lại không đổi được/);

    await act(async () => {
      fireEvent.click(within(first()).getByRole('button', { name: 'Kiểm tra lại' }));
    });
    expect(fake.api.agyRecheck).toHaveBeenCalledWith('antigravity_fake1');
    expect(screen.getByText('Đang đọc lại lanpham.ultra')).toBeTruthy();
    vi.mocked(fake.api.agyRecheck).mockRejectedValueOnce('notFound');
    await act(async () => {
      fireEvent.click(within(second()).getByRole('button', { name: 'Kiểm tra lại' }));
    });
    expect(screen.getByText('Chưa đọc lại được lan.ultra2')).toBeTruthy();
  });

  it('adds an account through the browser and says so', async () => {
    const fake = await open(withAgy({ accounts: [login(1)] }), { agyLoginDelayMs: 10 });
    expect(within(row('lan.ultra2')).queryByRole('button', { name: /Đăng xuất/ })).toBeNull();
    await act(async () => {
      fireEvent.click(addButton());
    });
    expect(screen.getByText(/Màn hình đồng ý ghi tên ứng dụng của Antigravity, không phải Quota Station/)).toBeTruthy();
    expect(addButton().disabled).toBe(true);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(fake.api.agyLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/^Đã thêm /)).toBeTruthy();
    expect(within(row('lan.ultra2')).getByRole('button', more('lan.ultra2'))).toBeTruthy();
    expect(screen.queryByText(/Đang chờ đăng nhập/)).toBeNull();
  });

  it('a login while an Antigravity switch runs says so and starts nothing', async () => {
    const fake = await open(withAgy({ accounts: [login(1)] }, { agySwitch: { busy: 1, listed: true, overwritten: null } }));
    await act(async () => {
      fireEvent.click(addButton());
    });
    expect(fake.api.agyLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Đang chuyển Antigravity')).toBeTruthy();
    expect(screen.getByText('Chờ lần chuyển xong rồi đăng nhập.')).toBeTruthy();
    expect(screen.queryByText(/Đang chờ đăng nhập/)).toBeNull();
    expect(addButton().disabled).toBe(false);
  });

  it('a pasted URL the login refuses keeps it waiting, and Huỷ ends it', async () => {
    const fake = await open(withAgy({}));
    await act(async () => {
      fireEvent.click(addButton());
    });
    const field = screen.getByLabelText(/Dán URL/);
    await act(async () => {
      fireEvent.change(field, { target: { value: 'http://localhost:1/oauth-callback?state=wrong&code=c' } });
      fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    });
    expect(screen.getByText('URL này không thuộc lần đăng nhập đang chờ.')).toBeTruthy();
    await act(async () => {
      fireEvent.change(field, { target: { value: 'http://localhost:1/oauth-callback?state=s' } });
      fireEvent.keyDown(field, { key: 'Enter' });
    });
    expect(screen.getByText('URL không có mã đăng nhập (code=…).')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    });
    expect(fake.api.agyLoginCancel).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Đã huỷ đăng nhập')).toBeTruthy();
    expect(screen.queryByText(/Đang chờ đăng nhập/)).toBeNull();
  });

  it.each([
    ['timeout', 'Hết 10 phút chờ đăng nhập'],
    ['noRefreshToken', 'Google không trả refresh token'],
    ['stateMismatch', 'Đăng nhập không khớp'],
    ['invalidGrant', 'Google từ chối mã đăng nhập'],
    ['keychain', 'Không lưu được vào Keychain'],
    ['network', 'Không kết nối được Google'],
    ['loggingOut', 'Đang đăng xuất một tài khoản'],
  ])('a login that ends with %s says so', async (kind, title) => {
    await open(withAgy({}), { agyLoginDelayMs: 0, agyLogin: () => ({ kind, detail: '' }) });
    await act(async () => {
      fireEvent.click(addButton());
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByText('Chưa có tài khoản nào đăng nhập trong app.')).toBeTruthy();
  });

  it('the advice for a missing refresh token names the page and the app to revoke', async () => {
    await open(withAgy({}), { agyLoginDelayMs: 0, agyLogin: () => ({ kind: 'noRefreshToken', detail: '' }) });
    await act(async () => {
      fireEvent.click(addButton());
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByText(/myaccount\.google\.com\/permissions, thu hồi quyền của "Antigravity Tools"/)).toBeTruthy();
  });

  it('logging out asks under the row first, then removes only that account', async () => {
    const fake = await open(withAgy({ accounts: [login(1), login(2)] }));
    await choose('lan.ultra2', 'Đăng xuất…');
    const ask = confirmFor('lan.ultra2');
    expect(within(ask).getByText('Đăng xuất lan.ultra2 khỏi Quota Station?')).toBeTruthy();
    expect(within(ask).getByText(/Antigravity\.app và agy vẫn đăng nhập như cũ/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Huỷ' }));
    });
    expect(screen.queryByRole('group', { name: 'Đăng xuất lan.ultra2' })).toBeNull();
    expect(fake.api.agyLogout).not.toHaveBeenCalled();

    await choose('lan.ultra2', 'Đăng xuất…');
    await act(async () => {
      fireEvent.click(within(confirmFor('lan.ultra2')).getByRole('button', { name: 'Đăng xuất' }));
    });
    expect(fake.api.agyLogout).toHaveBeenCalledWith('antigravity_fake2');
    expect(screen.getByText('Đã đăng xuất lan.ultra2')).toBeTruthy();
    expect(within(row('lan.ultra2')).queryByRole('button', more('lan.ultra2'))).toBeNull();
    expect(within(row('lanpham.ultra')).getByRole('button', more('lanpham.ultra'))).toBeTruthy();
  });

  /** Asks to log lanpham.ultra out and confirms, with the fake refusing as `refusal`. */
  async function refusedLogout(refusal: string) {
    const fake = await open(withAgy({ accounts: [login(1)] }));
    vi.mocked(fake.api.agyLogout).mockRejectedValue(refusal);
    await choose('lanpham.ultra', 'Đăng xuất…');
    await act(async () => {
      fireEvent.click(within(confirmFor('lanpham.ultra')).getByRole('button', { name: 'Đăng xuất' }));
    });
  }

  it('a logout the Keychain refuses says the account stays', async () => {
    await refusedLogout('keychain');
    expect(screen.getByText('Chưa đăng xuất được lanpham.ultra')).toBeTruthy();
    expect(screen.getByText(/tài khoản vẫn trong danh sách/)).toBeTruthy();
    expect(within(row('lanpham.ultra')).getByRole('button', more('lanpham.ultra'))).toBeTruthy();
  });

  it('a logout refused while an Antigravity switch runs says to try again after it', async () => {
    await refusedLogout('busy');
    expect(screen.getByText('Một lần chuyển Antigravity đang chạy. Chờ nó xong rồi thử lại.')).toBeTruthy();
    expect(within(row('lanpham.ultra')).getByRole('button', more('lanpham.ultra'))).toBeTruthy();
  });

  it('a logout while another runs says so', async () => {
    await refusedLogout('loggingOut');
    expect(screen.getByText('Một lần đăng xuất khác đang chạy. Chờ nó xong rồi thử lại.')).toBeTruthy();
  });

  it('a logout refused while a login waits says to finish or cancel it first', async () => {
    await refusedLogout('loggingIn');
    expect(screen.getByText('Một lần đăng nhập đang chờ. Xong lần đó, hoặc bấm Huỷ, rồi thử lại.')).toBeTruthy();
    expect(within(row('lanpham.ultra')).getByRole('button', more('lanpham.ultra'))).toBeTruthy();
  });

  it('a login the row does not list yet stays listed under the table', async () => {
    await open(withAgy({ accounts: [login(1), login(2), login(3)] }));
    const extra = within(others()).getAllByRole('listitem');
    expect(extra.map((r) => r.getAttribute('aria-label'))).toEqual(['lan.ultra3']);
    expect(within(extra[0]).getByRole('button', more('lan.ultra3'))).toBeTruthy();
  });

  it('an unreadable account list is reported and nothing can be added', async () => {
    await open(withAgy({ indexError: true }));
    expect(screen.getByText('Không đọc được danh sách tài khoản')).toBeTruthy();
    expect(addButton().disabled).toBe(true);
  });
});

/** Opens an account's ⋯ menu as a pointer does: Radix opens a menu on pointerdown. */
async function menu(name: string) {
  await act(async () => {
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Thêm thao tác cho ' + name }), { button: 0, ctrlKey: false });
  });
  return screen.getByRole('menu');
}

async function choose(account: string, item: string) {
  await menu(account);
  await act(async () => {
    fireEvent.click(screen.getByRole('menuitem', { name: item }));
  });
}

/** Presses a button and lets a login that ends by itself (`agyLoginDelayMs: 0`) end. */
async function pressAndWait(button: HTMLElement) {
  await act(async () => {
    fireEvent.click(button);
    await new Promise((r) => setTimeout(r, 10));
  });
}

describe('each Antigravity account’s ⋯ menu', () => {
  it('offers a new login at any time and a pause of the rotation, as the Claude tab does', async () => {
    for (const name of ['lanpham.ultra', 'lan.ultra2']) {
      cleanup();
      await open(withAgy({ accounts: [login(1), login(2)] }));
      const items = within(await menu(name)).getAllByRole('menuitem');
      expect(items.map((i) => i.textContent)).toEqual(['Đăng nhập lại…', 'Tạm dừng tự chuyển…', 'Đăng xuất…']);
    }
    // An account that is fine has no sign-in button on its row: only in the menu.
    expect(within(row('lanpham.ultra')).queryByRole('button', { name: 'Đăng nhập lại' })).toBeNull();
  });

  it('with one account there is no rotation to pause, but signing in again stays', async () => {
    await open(withAgy({ accounts: [login(1)] }));
    const items = within(await menu('lanpham.ultra')).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Đăng nhập lại…', 'Đăng xuất…']);
  });

  it('an account in use that must sign in again has only Đăng xuất in its menu, with no line above it', async () => {
    await open(withAgy({ accounts: [login(2, { status: 'needsLogin' })] }));
    expect(within(row('lan.ultra2')).getByText('Đang dùng')).toBeTruthy();
    expect(within(row('lan.ultra2')).getByRole('button', { name: 'Đăng nhập lại' })).toBeTruthy();
    const list = await menu('lan.ultra2');
    expect(within(list).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Đăng xuất…']);
    expect(within(list).queryByRole('separator')).toBeNull();
  });

  it('signs an account that is fine in again after asking, and says so', async () => {
    const fake = await open(withAgy({ accounts: [login(1), login(2)] }), { agyLoginDelayMs: 0, agyLoginPicks: 'antigravity_fake1' });
    await choose('lanpham.ultra', 'Đăng nhập lại…');
    const ask = screen.getByRole('group', { name: 'Đăng nhập lại lanpham.ultra' });
    expect(within(ask).getByText('Đăng nhập lại lanpham.ultra?')).toBeTruthy();
    expect(within(ask).getByText(/Chọn đúng lanpham\.ultra@example\.com; chọn tài khoản khác thì lanpham\.ultra không đổi\./)).toBeTruthy();
    expect(fake.api.agyLogin).not.toHaveBeenCalled();
    await pressAndWait(within(ask).getByRole('button', { name: 'Mở trang đăng nhập' }));
    expect(fake.api.agyLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Đã đăng nhập lại lanpham.ultra')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Đăng nhập lại lanpham.ultra' })).toBeNull();
  });

  it('a new login that lands on another Google account warns that the account meant is unchanged', async () => {
    await open(withAgy({ accounts: [login(1), login(2)] }), { agyLoginDelayMs: 0, agyLoginPicks: 'antigravity_fake2' });
    await choose('lanpham.ultra', 'Đăng nhập lại…');
    await pressAndWait(screen.getByRole('button', { name: 'Mở trang đăng nhập' }));
    expect(screen.getByText('Bạn vừa đăng nhập lan.ultra2, không phải lanpham.ultra')).toBeTruthy();
    expect(screen.getByText(/^Đăng nhập của lanpham\.ultra không đổi\. Đăng nhập của lan\.ultra2 được làm mới\. Đổi tài khoản Google trong trình duyệt sang lanpham\.ultra@example\.com rồi đăng nhập lại\.$/)).toBeTruthy();
    expect(screen.queryByText(/^Đã đăng nhập lại/)).toBeNull();
    cleanup();

    // An account not listed yet is added, and that is said too.
    await open(withAgy({ accounts: [login(1), login(2)] }), { agyLoginDelayMs: 0, agyLoginPicks: 'antigravity_other' });
    await choose('lan.ultra2', 'Đăng nhập lại…');
    await pressAndWait(screen.getByRole('button', { name: 'Mở trang đăng nhập' }));
    expect(screen.getByText('Bạn vừa đăng nhập Ultra 3, không phải lan.ultra2')).toBeTruthy();
    expect(screen.getByText(/Đăng nhập của lan\.ultra2 không đổi\. Ultra 3 được thêm thành tài khoản mới\./)).toBeTruthy();
  });

  it('pauses the rotation for an account after asking, marks its row, and puts it back', async () => {
    const fake = await open(withAgy({ accounts: [login(1), login(2)] }));
    await choose('lan.ultra2', 'Tạm dừng tự chuyển…');
    const ask = screen.getByRole('group', { name: 'Tạm dừng tự chuyển cho lan.ultra2' });
    expect(within(ask).getByText('Tạm dừng tự chuyển cho lan.ultra2?')).toBeTruthy();
    expect(within(ask).getByText(/Tự chuyển bỏ qua lan\.ultra2 cho tới khi bạn cho vào lại\. Bạn vẫn chuyển tay sang lan\.ultra2 được/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Huỷ' }));
    });
    expect(fake.api.agySetRotationPaused).not.toHaveBeenCalled();

    await choose('lan.ultra2', 'Tạm dừng tự chuyển…');
    await act(async () => {
      fireEvent.click(within(screen.getByRole('group', { name: 'Tạm dừng tự chuyển cho lan.ultra2' })).getByRole('button', { name: 'Tạm dừng' }));
    });
    expect(fake.api.agySetRotationPaused).toHaveBeenCalledWith('antigravity_fake2', true);
    expect(within(row('lan.ultra2')).getByText('nghỉ tự chuyển')).toBeTruthy();
    expect(within(row('lanpham.ultra')).queryByText('nghỉ tự chuyển')).toBeNull();
    expect(screen.getByText('Đã tạm dừng tự chuyển cho lan.ultra2')).toBeTruthy();

    const items = within(await menu('lan.ultra2')).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Đăng nhập lại…', 'Đưa lại vào tự chuyển', 'Đăng xuất…']);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Đưa lại vào tự chuyển' }));
    });
    expect(fake.api.agySetRotationPaused).toHaveBeenLastCalledWith('antigravity_fake2', false);
    expect(within(row('lan.ultra2')).queryByText('nghỉ tự chuyển')).toBeNull();
    expect(screen.getByText('Đã đưa lan.ultra2 lại vào tự chuyển')).toBeTruthy();
  });

  it('a paused account shows as one, and a pause the app refuses says why', async () => {
    const fake = await open(withAgy({ accounts: [login(1, { rotationPaused: true }), login(2)] }));
    expect(within(row('lanpham.ultra')).getByText('nghỉ tự chuyển')).toBeTruthy();
    vi.mocked(fake.api.agySetRotationPaused!).mockRejectedValueOnce('busy');
    await choose('lanpham.ultra', 'Đưa lại vào tự chuyển');
    expect(screen.getByText('Chưa đưa được lanpham.ultra lại vào tự chuyển')).toBeTruthy();
    expect(screen.getByText('Một lần chuyển Antigravity đang chạy. Chờ nó xong rồi thử lại.')).toBeTruthy();
    expect(within(row('lanpham.ultra')).getByText('nghỉ tự chuyển')).toBeTruthy();
  });

  it('an account waiting for a verification without Google’s link can still sign in again from its menu', async () => {
    const fake = await open(withAgy({ accounts: [login(1), login(2, { status: 'needsVerification', verify: false })] }), { agyLoginDelayMs: 0 });
    const second = () => row('lan.ultra2');
    expect(within(second()).getByText('cần xác minh')).toBeTruthy();
    expect(within(second()).queryByRole('button', { name: 'Mở trang xác minh' })).toBeNull();
    expect(within(second()).getByRole('button', { name: 'Kiểm tra lại' })).toBeTruthy();
    // From the menu a new login asks first, under the row.
    await choose('lan.ultra2', 'Đăng nhập lại…');
    expect(fake.api.agyLogin).not.toHaveBeenCalled();
    await pressAndWait(within(screen.getByRole('group', { name: 'Đăng nhập lại lan.ultra2' })).getByRole('button', { name: 'Mở trang đăng nhập' }));
    expect(fake.api.agyLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Đã đăng nhập lại lan.ultra2')).toBeTruthy();
    expect(within(second()).queryByText('cần xác minh')).toBeNull();
  });
});

describe('Antigravity quota reads', () => {
  it('opening the tab asks the app to read every account', async () => {
    const fake = await open(withAgy({ accounts: [login(1), login(2)] }));
    expect(fake.api.agyTabOpened).toHaveBeenCalledTimes(1);
    cleanup();

    const other = fakeApi(withAgy({ accounts: [login(1)] }), 'overview');
    vi.spyOn(other.api, 'agyTabOpened');
    render(
      <div className="qs app-window">
        <MainWindowApp api={other.api} clock={() => FIXTURE_NOW} />
      </div>,
    );
    await screen.findByRole('heading', { name: 'Tổng quan' });
    expect(other.api.agyTabOpened).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Antigravity' }));
    });
    expect(other.api.agyTabOpened).toHaveBeenCalledTimes(1);
  });

  it('a row says while the app reads it, and nothing once it is read', async () => {
    await open(withAgy({ accounts: [login(1, { reading: true }), login(2)] }));
    expect(within(row('lanpham.ultra')).getByText('đang đọc…')).toBeTruthy();
    expect(within(row('lan.ultra2')).queryByText('đang đọc…')).toBeNull();
    expect(within(row('lan.ultra2')).queryByText('lỗi đọc dữ liệu')).toBeNull();
  });

  it('a failed read says why and that the last numbers stay', async () => {
    await open(
      withAgy({
        accounts: [
          login(1, { readError: { kind: 'network', detail: 'fetchAvailableModels: no answer', retryAt: null } }),
          login(2, { readError: { kind: 'rateLimited', detail: '', retryAt: '2026-01-16T07:24:00.000Z' } }),
          login(3, { readError: { kind: 'rejected', detail: 'fetchAvailableModels: Google refused (400)', retryAt: null } }),
          login(4, { readError: { kind: 'unauthorized', detail: '', retryAt: null } }),
        ],
      }),
    );
    // In the table: a chip, coloured by whether the app reads it again by itself.
    const chip = (name: string) => within(row(name)).getByText('lỗi đọc dữ liệu');
    expect(chip('lanpham.ultra').className).toContain('bad');
    expect(chip('lan.ultra2').className).toContain('warn');
    // Why it failed and that the last numbers stay must still be there to read.
    expect(said(row('lanpham.ultra'))).toContain('lỗi đọc dữ liệu: không kết nối được Google. Giữ số cũ.');
    expect(said(row('lan.ultra2'))).toContain('lỗi đọc dữ liệu: Google báo gọi quá nhiều (429). Giữ số cũ; app đọc lại lúc 14:24.');
    // Under the table, the logins the row does not list keep the whole line.
    const extra = within(others()).getAllByRole('listitem');
    const line = (i: number) => within(extra[i]).getByRole('status');
    expect(line(0).textContent).toBe('lỗi đọc dữ liệu: Google từ chối (fetchAvailableModels: Google refused (400)). Giữ số cũ.');
    expect(line(1).textContent).toBe('lỗi đọc dữ liệu: Google không nhận đăng nhập (401). Giữ số cũ.');
    expect(line(1).className).toContain('bad');
    // The login stays as it is: a failed read is not a logout.
    expect(screen.queryByText('cần đăng nhập lại')).toBeNull();
  });

  it('an account Google refused is no longer read and can log in again', async () => {
    const fake = await open(withAgy({ accounts: [login(1), login(2, { status: 'forbidden', verify: true })] }));
    const second = row('lan.ultra2');
    expect(within(second).getByText('Google chặn')).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(second).getByRole('button', { name: 'Mở trang xác minh' }));
    });
    expect(fake.api.agyOpenVerification).toHaveBeenCalledWith('antigravity_fake2');
    // Google's page is the row's one button; a new login is in its menu.
    expect(within(second).queryByRole('button', { name: 'Đăng nhập lại' })).toBeNull();
    await choose('lan.ultra2', 'Đăng nhập lại…');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mở trang đăng nhập' }));
    });
    expect(fake.api.agyLogin).toHaveBeenCalledTimes(1);
  });

  it('a Mac with no account logged in still says it has no Antigravity, and reads nothing', async () => {
    await open(fixtureModel('no-antigravity', { antigravity: agyFixture() }));
    expect(screen.getByText('Máy này chưa có Antigravity')).toBeTruthy();
    expect(screen.queryByText(/đang đọc|lỗi đọc dữ liệu/)).toBeNull();
  });
});
