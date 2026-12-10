# How Quota Station works

This page is the technical side of the [README](../README.md): how the app
reads the quota, keeps and switches accounts, what it runs, and every file it
writes. [`SECURITY.md`](../SECURITY.md) lists what the app never reads, and how
keys and tokens are kept. UI labels are given in English, with the Vietnamese
label where it helps to find it.

- [The quota readers](#the-quota-readers)
- [The Claude accounts](#the-claude-accounts)
- [Antigravity logins, quota and switching](#antigravity-logins-quota-and-switching)
- [The OAuth client file](#the-oauth-client-file)
- [The pause flag and the switcher](#the-pause-flag-and-the-switcher)
- [What it reads and runs](#what-it-reads-and-runs)
- [The files it writes](#the-files-it-writes)
- [Uninstalling and removing data](#uninstalling-and-removing-data)

Each Mac runs its own copy and switches only its own machine; there is no
switch button for another Mac. Each Mac keeps its own Antigravity logins, and
nothing assumes another Mac has any. Each Mac installs and updates its own
copy.

The only things sent to another Mac are the rotation file and, when the owner
asks, the items of `Copy to another Mac` (`Chép sang Mac khác`).

## The quota readers

The app reads the quota itself, with its own readers in
`crates/quota-station-core/src/quota/` (ported from MIT code; where from is in
[`THIRD_PARTY.md`](../THIRD_PARTY.md)). None of them refreshes, rotates or
writes a login: an expired login shows as stale or as a sign-in to do, and the
vendor's own tool renews it when it next runs.

- **Codex**, on a Mac with a Codex folder: the access token and account id
  from `~/.codex/auth.json` (read only), then
  `GET https://chatgpt.com/backend-api/wham/usage`, or
  `https://chatgpt.com/backend-api/codex/usage` when that one does not answer,
  for the ChatGPT login's five-hour and weekly windows. Codex's `app-server` is
  never started for a read.
- **Antigravity**: `agy -p /quota --output-format json` (the first `agy` on the
  app's `PATH`, else in `/opt/homebrew/bin`, `/usr/local/bin` or
  `~/.local/bin`), with
  stand-ins for `open` and `xdg-open` first on its `PATH` so it cannot open a
  browser; when that gives no numbers, the language server
  of a running agy or Antigravity.app, found with `ps` and `lsof`, asked on
  127.0.0.1 for its quota summary with the CSRF token from its command line.
  The account's email is compared by a hash and never kept. An app opened from
  Finder has launchd's short `PATH`; an `agy` elsewhere is then read through
  the running agy or Antigravity.app.
- **Claude Code**, on a Mac where the app keeps no Claude account: its login
  from the Keychain item `Claude Code-credentials` (read with
  `/usr/bin/security find-generic-password` once the owner allowed it,
  otherwise only checked for), then `~/.claude/.credentials.json`, and
  `GET https://api.anthropic.com/api/oauth/usage`. Where the app keeps the
  Claude accounts, it reads them itself ([below](#the-claude-accounts)).

The app reads every 60 seconds while the popover or the main window is open
and every 5 minutes while both are hidden. It also reads when either opens,
after the Mac wakes and on `Refresh` (`Làm mới`). A reading younger than two
minutes for the same login is used without asking again
(`quota/<provider>.json` in the app's folder: windows, times and a hash of the
login only), and a read that fails shows the last numbers as stale. The check
after a switch asks again at once: a cached Claude reading may still be the
account from before the switch.

What the numbers mean:

- **5-hour / Week.** For the active account, this is the tighter of the live
  five-hour and seven-day windows. A tie shows the week. For the other accounts
  it is the effective percent of the app's own reading (the other account
  switcher's before the app keeps the accounts), labelled by the window that limits it.
- **Fable week.** For the active account, this is the live Fable weekly window.
  For the other accounts, it is the Fable scope of the same reading. When
  another window limits that account first, the scope is only a bound, so the
  app shows it as `≤98%` ("used at most") with no reset time.

## The Claude accounts

Quota Station keeps the Claude accounts itself, so no other app is needed to
switch or read them ([`claude-accounts.md`](claude-accounts.md) has the design;
adapted code is credited in [`NOTICE`](../NOTICE)).

- **Store.** Each account's login and its `oauthAccount` are in the login
  Keychain under the app's own service, `com.shin315.quota-station.claude`
  (`slot-N` and `slot-N.account`). `claude/accounts.json` in the app's folder
  holds the slot numbers, nicknames and the account ids; no email and no token
  is in a file.
- **Adding.** `Add account` (`Thêm tài khoản`) in the `Claude` tab opens a sheet
  with `Sign in with the browser` (`claude auth login` in a folder of its own,
  `claude/adding/`, so Claude Code's login does not change, unless the sign-in
  is of the account Claude Code is on: that new login goes to Claude Code too,
  written and read back as a switch writes it), taking the account
  Claude Code is signed in to, `Paste a setup-token` (a `claude setup-token`
  token, kept as a login without refresh; the field is a password field and the
  token is never shown again) and `Import from another account switcher` (once per Mac;
  again later only takes a newer login). Each row's `⋯` menu has `Details and
  nickname…`, `Sign in again…` and `Remove from this Mac…` (not the one in
  use). A sign-in again that ends signed in to another account says so in red:
  the account asked for is unchanged.
- **Switch.** Under Claude Code's own lock folders, the app keeps the live login
  of the account in use (unless its own copy is newer, as after a new sign-in
  while that login had died), writes the target's login to Claude Code's Keychain
  item and its `oauthAccount` to `~/.claude.json`, and reads both back, putting
  them back when they do not match. A login the app does not keep stops the
  switch, so it is never lost. A switch never refreshes a token. It drops
  nothing from MCP or plugin secrets in the live login.
- **Usage.** Each account's five-hour, weekly and Fable weekly windows come from
  Anthropic's usage endpoint, at most every 180 seconds an account, with a
  back-off after a failure or a 429. The account in use is read with Claude
  Code's own token and never refreshed by the app; another account whose token
  has under five minutes left is refreshed first
  (`POST https://platform.claude.com/v1/oauth/token`). The readings are
  `claude/usage.json`, and the Claude rows are built from them. Each reading
  keeps the plan the login it was read with names
  (`claudeAiOauth.subscriptionType`, which Claude Code writes at sign-in):
  `Pro`, `Max`, `Team` or `Enterprise` beside the account; a login without
  it (a setup-token) shows none. Its email and
  organization come from the app's Keychain items, stay in memory, go to the
  windows only while `Show emails` is on, and are never written to a file or a
  log.
- **Automatic switching.** While `Auto-switch when quota runs out` runs, or
  `Settings › Advanced › Show advanced features` is on, a switch in `Details and nickname…` lets automatic
  switching use the account, and the `⋯` menu can pause automatic switching
  for it (it is never switched to, but kept by the usual rules while in use,
  and can still be switched to by hand).
- **Auto-switch when quota runs out** (`Tự chuyển khi hết quota`). What the
  rotation does on a computer with no rotation rules file, for any kind of
  account. At each run it looks at the account in use: when its fuller window
  (5-hour or week) reaches the threshold (`autoSwitchAt` in `settings.json`,
  90 by default, 50 to 99, set in `Settings › Services`), Claude Code moves to
  the account with the least used of that window, of those with a fresh
  reading with a number (so not one that must sign in again), not held out, and under the
  threshold in both windows; equal ones go to the less used other window, then
  the lower number. With none, nothing moves (`wait (no account with room)`)
  and alert 1 tells the owner; without a fresh reading of the account in use,
  nothing moves either. It primes nothing. The switch is the one a switch by
  hand makes (Claude Code's locks, the check that it landed), and it logs
  `switch to slot N (full 5h: slot A at P%, Q% used)`; the app then sends one
  notification for it (alert 9) when the line is under 30 minutes old. The
  pause flag holds it as it holds the rotation. With a rotation rules file the
  rules below decide instead, and the threshold is not read; a rules file its
  rules refuse, or that cannot be read, stops the rotation (`stay (no rotation
  rules)`) rather than falling back to the threshold.
- **Rotation.** The earlier rotation script's rules, ported line for line, on the
  app's own copy of the rotation file (`claude/rotation`; the rules editor and
  the copy to the other Macs work on it), with two changes. The Team account
  whose weekly window resets soonest goes first, so a week is used before it
  resets unused: while the Team account in use has room, the rotation moves to
  a Team account with room whose week resets sooner (and Fable left if the
  account in use has Fable; never off an account that leaves the rotation), and
  when a window of the account in use reaches the threshold, it takes the Team
  account with room whose week resets soonest, then whose five-hour window
  ends first. So when the five-hour window of the account whose week resets
  first runs out, the rotation moves to the other account and comes back once
  that window resets. Weekly resets under an hour apart count as the same
  time, and an unknown one counts as last. And the early switch is on: while
  the Team account in use has room, the rotation moves to another Team account
  whose five-hour window has started and ends sooner, when that account has
  room, at least 20 minutes of that window left and at least 10 points of it
  before the threshold, a week that resets no later than the one in use's (and
  Fable left if the account in use has Fable); of several, the window that ends
  first. So a window is used before it resets unused, for about one switch back
  (each switch makes every running session read its context again). With no
  such account the one in use is kept until a window reaches the threshold, as
  in the script. Turning on `Auto-switch when quota runs out` (labelled
  `Auto-switch with Quota Station` in the rotation's own card while
  `Settings › Advanced` is on) loads the app's LaunchAgent,
  `com.shin315.quota-station.rotation`, which runs `quota-station claude rotate`
  every 180 seconds whether or not the app is open, and logs to
  `claude/rotation.log`; a failed step is logged with its cause on the same
  line (`switch to slot N failed: <kind>: <reason>`), never a token. While
  the old auto-switcher's LaunchAgent is loaded (or `launchctl` cannot
  answer), the rotation, the switch sheet and `quota-station claude switch`
  write nothing, so two switchers never rotate the same refresh token. On
  Windows the app runs the rotation itself every three minutes while it runs.

### The command line

The binary inside the app answers without a window:

```sh
QS="/Applications/Quota Station.app/Contents/MacOS/quota-station"
"$QS" claude status --json          # every account's windows and the one in use
"$QS" claude run 3 -- -p "…"        # claude as account 3, without switching
"$QS" claude session 3              # account 3's folder, for CLAUDE_CONFIG_DIR
```

`status --json` prints `schemaVersion`, `generatedAt`, `activeSlot` and
`accounts[]` (`slot`, `alias`, `active`, `kind`, `status`
`fresh`/`stale`/`noData`/`reloginRequired`/`liveExpired`, `fetchedAt`, `ageSeconds`,
`windows.fiveHour|sevenDay|fable` with `usedPercent` and `resetsAt`, and
`error`); emails only with `--emails`, and `--refresh` reads the accounts that
are due first. The same object is written to `claude/state.json` after every
read. `run N` runs `claude` with `CLAUDE_CONFIG_DIR` set to
`claude/sessions/N/`, whose login is the Keychain item Claude Code keys to that
folder, with the variables that would override that login
(`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN` and two
`*_FILE_DESCRIPTOR` ones) removed, and returns `claude`'s exit code. For the
account in use it runs `claude` on Claude Code's own login;
`--require-session` refuses that instead. `quota-station claude help` lists the
rest (`switch`, `import`, `add [--current | --token [--email E]]`, `remove`,
`alias`).

Each account also has `enabled` (in the rotation), and the rest takes
`rotate [--dry-run]`, `rotation on|off`, `enable` and `disable` too.

## Antigravity logins, quota and switching

These parts contain adapted code under CC BY-NC-SA 4.0 (credited in
[`NOTICE`](../NOTICE)) and are built only with the `antigravity-accounts`
feature (see [`THIRD_PARTY.md`](../THIRD_PARTY.md)). Without it the `Antigravity` tab is marked
`read-only` (`chỉ đọc`): it reads the account signed in, and logs nothing in.

- **Logins.** `Add account` opens Google's consent screen in the default
  browser, with Antigravity's own OAuth client, so the screen names Antigravity,
  not Quota Station. The flow: a loopback callback on a random
  port, a fresh `state`, a 10-minute wait, the code exchange, then userinfo for
  the email. A browser that cannot reach the app can paste the callback URL
  instead. The card lists the accounts by number (the order the Antigravity row
  uses) with `signed in`, `sign in again` (Google refused the refresh token),
  `needs verification` or `blocked by Google`, `Sign in again` (the row's
  button for an account whose state needs it, else `Sign in again…` in its
  `⋯` menu, which asks first under the row), and `Sign out…` in the `⋯` menu
  with a confirmation in the row. A new sign-in keeps the account
  Google's page was signed in to: when that is not the account it was meant
  for, the window says so and that account is unchanged. Signing out forgets the account in this app
  only: Antigravity.app and agy stay signed in. The OAuth client comes from
  the Antigravity installed on the same computer
  ([below](#the-oauth-client-file)); without one the card says what to do
  and cannot add.
- **Quota.** The app reads the quota of the accounts logged in here itself:
  the token, refreshed only when it has under five minutes
  left, then Cloud Code's `fetchAvailableModels`, `retrieveUserQuotaSummary`
  and `retrieveUserQuota` (each model's quota; left out when it fails)
  with Antigravity's user agent and headers (`antigravity/<version>
  darwin/<arch>`; the version is that of `/Applications/Antigravity IDE.app`,
  or `1.20.5` without it, and always on Windows). `loadCodeAssist`,
  which gives the account's project and whether it is a GCP ToS account, is
  asked after a login and while the token lacks either (a
  failed answer ends the read like a failed quota call: the last reading stays,
  and a 429 or 5xx backs the account off); a GCP ToS account with a project is
  read from `cloudcode-pa.googleapis.com`, every other from
  `daily-cloudcode-pa.googleapis.com`. Each reading goes, in the quota cache
  layout, to the app's `antigravity/` folder; the Antigravity row lists every
  account from there, beside the live read of the account in use.
  When the summary omits Gemini, the models' own quota gives one Gemini
  window: every Gemini model (Argon apart) of `retrieveUserQuota`'s answer,
  else of `fetchAvailableModels`', must agree on the fraction left and the
  reset, and at least two must say it. A reset within five hours of the
  reading makes it the five-hour window, a later one within a week the
  weekly window. The other Gemini window is not reported, and the row says
  so (`Google không báo`, `not reported`), except for the account a fresh
  live reading matches, whose missing Gemini windows come from that reading
  (agy's own, which also replaces the models' number). One recovered Gemini
  window is shown on its own; automatic switching uses Gemini only with both.
  The plan: `loadCodeAssist`'s `paidTier` (`g1-pro-tier`, `g1-ultra-tier`)
  shows as `Pro` or `Ultra` beside the account. It is asked with a quota read
  when the plan was last asked for over an hour ago (a failure then keeps
  the last plan, is not retried within the hour, and the read goes on) and
  kept in `antigravity/plans.json` (the tier's id and
  name and when it was read, by account id; no email, no token). A plan not
  read, or a tier the app does not know, shows no badge.
  The pace: the account in use with each of the
  app's reads, the others every 10 minutes and when the `Antigravity` tab opens,
  one account at a time, and no account twice within a minute (a reading
  younger than that is used as it is). A network error on
  `fetchAvailableModels` is tried three times, a second apart;
  after that, or after any other failure, the last numbers stay with their age
  and the row says `read failed: …`. After a 429 or a 5xx the account waits at
  least 2 minutes, then 4, 8, 16 and at most 30. A 403 on
  `fetchAvailableModels` marks it `blocked by Google` and stops its reads until
  a new login; an account that needs a new login is not read either. An
  account Google wants verified (or says needs a subscription) is still read,
  so it clears by itself once Google stops asking (a verification done
  anywhere, a subscription taken), but every 30 minutes, not with
  the account-in-use reads; a new login, `Check again` (its row's button, or in
  its `⋯` menu when Google sent a verification page) and the tab
  opening read it at once. Its status keeps Google's reason code and the
  moment it first needed it (a refused read does not move that moment), and
  a full reading clears it. A Mac with no account logged in reads nothing.
- **Switching.** The sheet names the account and its allowances, says whether
  Antigravity.app runs, and that a running `agy` session keeps the old account
  until it restarts. While Antigravity.app runs it offers `Quit the app, then
  switch` (quit the app politely, switch, open it again), `Switch, keep the app
  open` (the running app may write its old login back) and `Cancel`; when it
  does not run, only `Switch` and `Cancel`. The switch makes the token fresh
  and, while the token lacks a project or the GCP ToS mark, asks
  `loadCodeAssist` for them as the quota read does (60 seconds at most); it
  quits the app and waits up to 20 seconds when asked (an app that does not
  quit stops the switch before the shared login is touched; `Switch` stops if
  the app runs again by then), writes the login Antigravity.app and agy share
  with a `security` command (on Windows the Credential Manager
  credential, with `CredWriteW`), then points the app's account index
  and binding at the new account and opens the app again. Five seconds later it
  reads Antigravity again and says it switched, that agy still uses the old
  account or could not be read, or why it did not switch. Antigravity.app older
  than 2.0 is named and refused, and one whose version cannot be read stops the
  switch before anything is written. A switch is refused, with a message, while
  an Antigravity login, logout or another switch runs, and a login is refused
  while a switch runs. For six hours after a switch, a reading that shows the
  old account back in use is counted as an overwrite and brings a notification;
  the `Antigravity` tab also shows the banner `Antigravity switch overwritten`
  (`Chuyển Antigravity bị ghi đè`) with `Switch again` and `Cancel`. On
  Windows the app is `Antigravity.exe`, closed with `taskkill` without `/F`
  and started again from its folder; [`SECURITY.md`](../SECURITY.md#what-the-app-keeps)
  says where it is looked for and how.

### Terms of service

Logging in with Antigravity's client and reading quota as Antigravity does
carries no more terms-of-service risk than Antigravity's own use: the app
makes the same calls, with the same user agent and headers, no more often.
[`SECURITY.md`](../SECURITY.md) says what could happen and which changes would
make the risk larger.

## The OAuth client file

The Antigravity login uses Antigravity's own OAuth client. Its id and secret
are not in this repository and the app ships without them: it finds them in
the Antigravity installed on the same computer, so adding an account needs no
setup. Antigravity's programs carry the client among their strings; the app
reads those files as plain files and keeps, of the strings beside the markers
`.apps.googleusercontent.com` and `GOCSPX-`, the id and the secret whose
SHA-256 are the two hashes in the source
(`crates/quota-station-core/src/antigravity/discover.rs`). Finding it never
runs, changes or signs those programs. The client it finds stays in its
memory, never in a file, a log or the app's windows; the id goes to Google's
consent page, as in any OAuth login. It looks in, in this order:

| | The desktop app and the IDE (each searched for `language_server*`) | The `agy` CLI |
|---|---|---|
| macOS | `/Applications/Antigravity.app`, `/Applications/Antigravity IDE.app`, the same in `~/Applications` (the desktop app keeps it in `Contents/Resources/bin/language_server`) | `agy` on the `PATH`, `~/.local/bin/agy` (where its installer puts it), `/opt/homebrew/bin/agy`, `/usr/local/bin/agy` |
| Windows | `Antigravity` and `Antigravity IDE` in `%LOCALAPPDATA%\Programs`, `%PROGRAMFILES%` and `%PROGRAMFILES(X86)%` (the desktop app keeps it in `resources\bin\language_server.exe`) | `agy.exe` on the `PATH`, `%LOCALAPPDATA%\agy\bin\agy.exe` (where its installer puts it), `~\.local\bin\agy.exe` |

Files under 1 MB or over 1 GB are passed over, and so are folders inside an
install folder that are symlinks (the install folder itself and a CLI on the
`PATH` may be symlinks). The result is kept while the programs found are the
same files, with the same length and time; once one changes, as when
Antigravity updates itself, or one appears or goes, they are read again.

When it finds none, the `Antigravity` tab says what to do: install
Antigravity (the app or the `agy` CLI) when there is none, or update
Antigravity and Quota Station when the installed build's client is not the
one the app knows.

### By hand

An `oauth-client.json` in the app's folder, when there, is used instead of
the installed Antigravity's client. Put the real values in place of both
`<…>`, in a file readable only by you. On a Mac:

```sh
mkdir -p ~/Library/Application\ Support/com.shin315.quota-station
( umask 077
  cat > ~/Library/Application\ Support/com.shin315.quota-station/oauth-client.json <<'JSON'
{ "client_id": "<client id>.apps.googleusercontent.com", "client_secret": "<client secret>" }
JSON
)
```

On Windows the file is `%APPDATA%\com.shin315.quota-station\oauth-client.json`
(`C:\Users\<you>\AppData\Roaming\…`). In PowerShell:

```powershell
$dir = Join-Path $env:APPDATA 'com.shin315.quota-station'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Set-Content -Encoding ascii -Path (Join-Path $dir 'oauth-client.json') -Value '{ "client_id": "<client id>.apps.googleusercontent.com", "client_secret": "<client secret>" }'
```

Windows keeps no file mode: your user profile's folder already keeps other
users out. A file saved from Notepad works too.

The app refuses the placeholders, on a Mac a file others can read (it must be
mode 600), and anything that is not this JSON; a file it refuses is reported,
not passed over, and once it is removed the app looks in the installed
Antigravity again. `Settings › Services` shows whether there is a client
(`Antigravity OAuth client`), and the `Antigravity` tab says what is missing.

## The pause flag and the switcher

The rotation decides on its own every three minutes; a pause only asks it to
wait. The pause flag is `claude/pause` in the app's folder (it was in the
earlier rotation script's folder under `~/.config`; the first read after the
move carries a flag left there over as it is and removes the old file)
(`until = YYYY-MM-DDTHH:MM` in local time and `reason = …`; no `until` pauses
until resumed), written through a temporary file and a rename; resuming
deletes it. The app's own rotation has the guard built in: while the flag holds
it switches nothing; once `until` has passed, it deletes the flag and goes on,
and its dry run prints `paused until <until>: <reason>` (or
`paused indefinitely: <reason>`). The earlier rotation script, which is
not part of this repository, does not read the flag in the app's folder, so a
pause stops it only once it reads that file with the same guard. `until` is
compared with the local time as text, the same rule in both, so they agree on
when a pause ends. When a dry run made while the flag holds
still prints a normal decision, the app reports that the switcher ignores the
flag and does not show Claude as paused.

## What it reads and runs

- The quota, as [above](#the-quota-readers).
- The Keychain access button (`Grant once`, `Cấp quyền một lần`) reads Claude
  Code's Keychain item once with `/usr/bin/security`, so macOS shows its own
  prompt; after `Always Allow` the quiet reads go on by themselves. The app
  opens Claude Code's Keychain item only to read the quota, and to keep and
  switch the Claude accounts; the other Keychain items it opens are its own.
- No email or account id from a read is kept or shown. Before each read the app
  reads the Claude accounts that are due and rewrites `claude/state.json`.
  Before the app keeps an account, the row has the one login Claude Code is
  on.
- Switching Claude runs no other program: the app takes Claude Code's lock
  folders, then `/usr/bin/security` reads and writes Claude Code's item
  `Claude Code-credentials` and its own items, and the app rewrites
  `oauthAccount` in `~/.claude.json`. `Sign in with the browser` runs
  `claude auth login` (the first `claude` on `PATH`, else in `~/.local/bin`,
  `/opt/homebrew/bin` or `/usr/local/bin`) with `CLAUDE_CONFIG_DIR` set to
  `claude/adding/`; `Import from another account switcher` reads that tool's
  backup folder in your home folder and its Keychain items once and writes
  nothing there.
- Live sessions are counted from `~/.claude/sessions/*.json`: only the `pid`
  and `kind` fields are read, and a session counts when its process is alive.
- The rotation: a dry run of its rules (or of the threshold, without a rules
  file) in the app (no program runs and nothing switches), the last line of `claude/rotation.log` (of
  the earlier rotation script's log in `~/Library/Logs` before the app keeps an
  account), and `launchctl list` for `com.shin315.quota-station.rotation` and
  the old auto-switcher's LaunchAgents. These run with each read while
  the popover or the main window is open, and after a switch or a pause; while
  both are hidden only the pause flag is read. `Auto-switch with Quota Station`
  runs `launchctl bootstrap` or `bootout` for the app's own LaunchAgent only;
  the app never loads, stops or removes the older ones. The rules editor's
  preview runs the same dry run on the draft, in memory.
- Copying the rotation file runs `ssh -o BatchMode=yes -o ConnectTimeout=5 -T
  <alias>` with one of two fixed scripts: one prints the rotation file (the
  app's `claude/rotation` when that Mac's app keeps accounts or has its own
  rotation file, else the earlier rotation script's file under `~/.config`),
  the other takes
  the new file on stdin, keeps a backup, renames it into place and prints it
  back. Batch mode means SSH never asks for a password or a host key. An alias
  must start with a letter or digit, hold only letters, digits and `. - _ @`,
  and be at most 64 characters. The `ssh` used is the first on `PATH`, else
  `/usr/bin/ssh`.
- Antigravity logins talk to Google when the owner presses `Add account` or
  `Sign in again`: the consent page opens in the browser (`open <url>`), then
  `https://oauth2.googleapis.com/token` and
  `https://www.googleapis.com/oauth2/v2/userinfo`. Before a quota read, a token
  with under five minutes left is refreshed at the same token URL. The tokens go
  to the app's own Keychain items through `/usr/bin/security
  add-generic-password`, `find-generic-password` and `delete-generic-password`,
  service `com.shin315.quota-station.antigravity` (on Windows, to the app's own
  files sealed by DPAPI). The OAuth client comes from reading Antigravity's
  own programs, as plain files and never run ([The OAuth client
  file](#the-oauth-client-file)).
- Antigravity quota reads, at the pace above:
  `POST https://daily-cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels`
  `…/v1internal:retrieveUserQuotaSummary` and `…/v1internal:retrieveUserQuota`
  (on `cloudcode-pa` for a GCP ToS account with a project), and
  `…/v1internal:loadCodeAssist` when the token lacks a project or the GCP ToS
  mark, or the plan is over an hour old. The Antigravity version comes from the
  bundle's `product.json` or, through `/usr/bin/plutil -p`, its `Info.plist`;
  the bundle is only read.
- Switching Antigravity runs, when the owner confirms:
  `plutil -extract CFBundleShortVersionString raw` on Antigravity.app's
  `Info.plist`, `pgrep -f /Applications/Antigravity.app/Contents/MacOS/Antigravity`,
  `osascript -e 'tell application id "com.google.antigravity" to quit'` and
  `open -b com.google.antigravity` (only with `Quit the app, then switch`),
  `…/v1internal:loadCodeAssist` while the token lacks a project or the GCP ToS
  mark, `security add-generic-password -U -s gemini -a antigravity -w
  go-keyring-base64:<…>` (no `-A`: the item's access is left as it is), and then the Antigravity quota read above, without
  the cache. Opening the sheet runs only the `plutil` and `pgrep` questions.
  On Windows it writes Credential Manager's `gemini:antigravity` with
  `CredWriteW` and runs `taskkill /PID <pid> /T`, `Antigravity.exe
  --reuse-window` and, when `product.json` gives no version, PowerShell
  ([`SECURITY.md`](../SECURITY.md#what-the-app-keeps)).
- History and notifications read, after each read: the app's own Antigravity
  and Codex switch logs and, while an overwrite card waits for an answer,
  `pgrep` for Antigravity.app, the last 64 KB of the switcher's log, and the
  rotation file (where the app keeps no Claude account).
  The cards go through macOS's own
  notification center (`UNUserNotificationCenter`); `Open System Settings` runs
  `open x-apple.systempreferences:com.apple.Notifications-Settings.extension`.
- `Open at login` (`Mở khi đăng nhập`) registers and unregisters the app with
  macOS's `SMAppService.mainApp`, only when the switch is pressed; Settings asks
  macOS for the switch's state when it opens.
- The app's update check asks GitHub's API for this repository's latest release
  once a day while `Tell me about new versions` / `Check for app updates` is on,
  and on `Check for new versions`, and keeps the answer in `release.json`.
  Only when pressed, `Download and install` on a release build that installs
  releases itself (Tauri's updater, [`docs/releasing.md`](releasing.md))
  reads `latest.json` from the latest release, downloads this system's
  updater file, checks its signature against the update key built into the
  app and installs it over the running copy; on macOS `/bin/sh` then waits for
  the app to end and starts the new copy, on Windows the installer closes the
  app and opens the new one. A copy Homebrew installed only shows
  `brew upgrade --cask shin315/tap/quota-station`; a release build without
  the update key, and `Open the download` after a failed install, opens the
  release's DMG or installer (or its page) in the browser. A build from
  source is never replaced by a download.
- `Update from source` (`Cập nhật từ mã nguồn`, not on Windows) runs,
  only when pressed, `git -C <clone> pull --ff-only` (with
  `GIT_TERMINAL_PROMPT=0` and `GIT_SSH_COMMAND="ssh -o BatchMode=yes"`, so git
  never waits for a password), `git -C <clone> rev-parse HEAD`, and then, unless
  this copy was built from that commit, `/bin/bash <clone>/scripts/install.sh
  --dest <the folder this app is in> --no-open`. After an install it reads the
  version from the new copy's `Info.plist`, for the line that says what was
  installed. `Restart` (`Mở lại`) quits the app and has `/bin/sh` wait for it to
  end before `open` starts the new copy.
- Codex, while the popover or the main window is open every 60 seconds, every 5
  minutes while both are hidden, and when the `Codex` tab opens: `config.toml`
  in the Codex folder; the shape of `auth.json` (which kind of login it holds;
  no value is kept); `ps -ww -Ao tty=,command=` for terminal sessions, Codex App,
  the background process and another Codex switcher; `codex --version`; the
  first line of each `sessions/**/rollout-*.jsonl` for its provider; and whether
  that other switcher's app and its folder in your home folder exist (nothing
  inside is read). It checks the custom provider answers with `GET <base_url>/models`
  with no key and no login, five seconds at most, three tries; any HTTP answer,
  a 401 included, counts. (`Check` (`Kiểm tra`) when adding a provider is the
  one call that sends the key typed there, as a bearer token, to the same
  address.) A switch writes `config.toml` as described in
  [features.md](features.md#codex); with the restart box ticked, or from the
  restart sheet, it runs `codex app-server daemon restart` with `CODEX_HOME`
  set. Signing a ChatGPT account in runs `codex login` (or `codex login
  --device-auth` for a device code) with `CODEX_HOME` set to that account's own
  folder, removing one can run `codex logout` there, the folders are left out
  of Time Machine with `/usr/bin/tmutil addexclusion`, and `Wake ChatGPT` runs
  `codex exec` in each chosen account's folder with `--ignore-user-config
  --ignore-rules --sandbox read-only --ephemeral`, 180 seconds at most, then
  deletes what that run left in the folder.
- MCP, when the `MCP` tab opens, on `Read again`, and after each write:
  `~/.claude.json` (only its `mcpServers`), the Codex folder's `config.toml`
  (only `[mcp_servers]`) and `~/.gemini/config/mcp_config.json`; whether
  `claude` and each server's command are in the usual folders; and, for a
  server whose key must come from the app, whether its Keychain item is there
  (never its value until a write needs it). After a preview the owner confirmed
  it writes those two files and runs `claude mcp add-json` and
  `claude mcp remove` with `--scope user`.
- Backups, when the `Backup` tab opens, after each MCP write and once a day: the
  backup folder (iCloud Drive's `Quota Station Agents` unless `Settings ›
  General › Backup folder` says otherwise), each pack's `manifest.json` (and
  whether iCloud has downloaded it). A pack holds `manifest.json`, `mcp.json`,
  `secrets-needed.json`, `skills.json`, `plugins.json`, `instructions.json` and
  a `skills/` folder with the skills installed by hand, with no key. A restore
  reads them and writes the agent files as the MCP tab does, installs skills
  with `npx skills`, copies the others into `~/.agents/skills`, runs
  `claude plugin …` and `codex plugin …` to install plugins, writes the
  instruction files the owner ticked (keeping the old ones in
  `backups/instructions/`), and keeps `agents/restore-last.json` (what the undo
  needs, no key).
- Skills, when the `Skills` tab opens and on `Read again`: the shared folder
  `~/.agents/skills` and its lock file `~/.agents/.skill-lock.json` (read only),
  `~/.claude/skills`, `~/.gemini/config/skills`, the Codex folder's `skills` and
  the `[[skills.config]]` entries of its `config.toml`. After a preview the
  owner confirmed it makes or removes links in the two folders and writes those
  entries. `npx -y skills …` runs only on `Find skills`, `Read SKILL.md`,
  `Install`, `Update` and `Remove for good`, in an empty folder of the app's.
  Once a day (unless `Check for skill updates` is `Off`) it asks
  `api.github.com/repos/<owner>/<repo>/git/trees/HEAD` once per repository in
  the lock file, with no token, and keeps what it found in
  `agents/skill-updates.json`.
- Plugins, when the `Plugins` tab opens: `claude plugin list --json`,
  `claude plugin marketplace list --json` and `codex plugin list --json`, and
  each installed plugin's own folder. Nothing else of the two commands.
- Instruction files, when the `Instruction files` tab opens:
  `~/.claude/CLAUDE.md`, `~/.claude/rules/**/*.md` (three folders deep, at most
  200 files), the Codex folder's `AGENTS.md`, `~/.gemini/GEMINI.md` and the
  files added by hand; the choices made there are `agents/instructions.json`.
  It never writes them, except when a restore, or a copy from another Mac,
  puts back a file the owner ticked.
- Copying to another Mac, on `Compare` and the copy in the `Copy to another
  Mac` tab: `ssh -o BatchMode=yes -o ConnectTimeout=5 -T <alias>` with one fixed
  script that finds `Quota Station.app` in `/Applications` or
  `~/Applications`, checks its `Info.plist` with `/usr/bin/plutil` and runs
  `quota-station agents read|export|start|status`; whatever a call carries goes
  on stdin, and each call stops after 20 seconds. On the Mac written to, the app
  keeps `agents/copy-job.json` (the write running, no key) and, while it runs,
  the items in `agents/incoming/`.
- Variables that override a login: the bytes of `~/.zshenv`, `~/.zprofile`,
  `~/.zshrc`, `~/.bash_profile` and `~/.profile`, searched for eleven names at
  the start of a line and zeroed after (never run or `source`d), and
  `/bin/launchctl getenv NAME` for each name, whose output is only asked whether
  it is empty, then zeroed. `Open file` runs `/usr/bin/open` on that file (a
  `vscode://`, `cursor://` or `zed://` URL at the line, else `-t`). `Ignore` is
  `agents/env-ignored.json`.
- Configuration sets: the MCP and Skills tables as their tabs read them, and
  `~/.claude/sessions` and the process list for the sessions running now. The
  sets and the last apply's undo (names and on or off, no key) are
  `agents/sets.json`. Every write is the MCP or Skills tab's.
- Agent updates: each tool's version and how it was installed, and the newest
  version from where it was installed; `Update` runs the tool's own update only
  when pressed, stops after 10 minutes, and keeps its log in `cli-updates/`. The
  last check is `cli-tools.json`.
- Token statistics: `~/.claude/projects/**/*.jsonl` and the Codex folder's
  `sessions/` and `archived_sessions/`, for each line's token counts, model,
  time and project folder only; the bytes are zeroed after. Antigravity's
  `~/.gemini/antigravity-cli/conversations/*.db` (opened read only, the
  `metadata` of each step for its time, model and token counts) and
  `conversation_summaries.db` (the folder of each conversation). The counts are
  `stats/index.json` (no text). Nothing is sent anywhere.

## The files it writes

Everything is in `~/Library/Application Support/com.shin315.quota-station/` on
macOS (on Windows, `%APPDATA%\com.shin315.quota-station\` and, for data and
keys sealed to that PC, `%LOCALAPPDATA%\com.shin315.quota-station\`)
unless named otherwise, and each file is written through a temporary file and
a rename.

- `settings.json` (its own settings), `release.json` (the last release check)
  and `cli-tools.json` (the last Agent updates check), `cli-updates/` (their
  logs), and `rotation-sync.json` (where each other Mac stands with the
  rotation file).
- `quota/<provider>.json`: the last reading of each service (windows, times and
  a hash of the login only).
- `claude/`: the Claude accounts (`accounts.json`, `usage.json`, `state.json`,
  `sessions/`, `adding/` and the lock file `.lock`, and the rotation's
  `rotation`, `rotation.log`, `pause`, `prime` and `prime-state/`), no email
  and no token.
- `update/install.log`: the last update from source's build output.
- `antigravity/accounts.json` (the account index, no token; `rotation_paused`
  on an account held out of the rotation),
  `antigravity/status.json` (accounts that need a new login or a verification,
  or that Google refused),
  `antigravity/cache/quota_api_v1_desktop/authorized/<SHA-256 of the email>.json`
  (each account's last quota reading, no token), `antigravity/plans.json`
  (each account's plan and when it was read, by account id), and
  after an Antigravity switch `antigravity/antigravity_legacy_instances.json`
  (the account bound to Antigravity.app, read by the Antigravity row),
  `antigravity/switch-log.jsonl` and
  `antigravity/watch.json`.
- `history/history.jsonl` (the app's own switches, at most 500 lines) and
  `alerts/alerts.json` (what was sent, answered and snoozed: the newest 30
  cards), no email or token.
- `codex/state.json` (the hash of the app's last write, to tell a change made
  outside the app), `codex/switch-log.jsonl` (the last 200 switches),
  `codex/accounts.json` and `codex/accounts/<n>/` (the ChatGPT accounts the app
  keeps, each folder owner only and out of Time Machine), `codex/wake.json`
  (`Wake ChatGPT`'s settings and runs) and `backups/codex/config.toml.<time>`
  (the newest 10 copies of Codex's `config.toml` before each write, mode 600 in
  a folder only you can open, every key replaced by `<redacted>`).
- `backups/claude/` and `backups/antigravity/` (the same for Claude Code's MCP
  list and Antigravity's `mcp_config.json`), `backups/instructions/`,
  `agents/mcp-store.json` (the servers the app keeps, no key),
  `agents/mcp-log.jsonl` (the last 200 MCP writes), `agents/skill-updates.json`,
  `agents/instructions.json`, `agents/restore-last.json`, `agents/sets.json`
  and `agents/env-ignored.json`; on a Mac being copied to,
  `agents/copy-job.json` and `agents/incoming/`.
- `stats/index.json`: the token counts, no text.
- Outside that folder: the rotation file with its backups
  (`rotation.bak-<time>`, the newest 10), and the earlier rotation script's
  pause flag under `~/.config` only to carry it over to `claude/pause` and
  remove it.
- Outside that folder, the agents' own files (`config.toml`,
  `~/.claude.json`, `mcp_config.json`, the skill folders and links, the
  instruction files, Claude Code's Keychain item) are written only after a
  preview or a sheet the owner confirmed.

## Uninstalling and removing data

1. In `Settings › General`, turn `Open at login` off (or remove Quota Station in
   System Settings › General › Login Items on a Mac, or in Task Manager's
   `Startup apps` on Windows).
   If `Auto-switch when quota runs out` is on, turn it off in the `Claude` tab
   (or run `quota-station claude rotation off`).
   To have the older switcher rotate Claude again, load its plist again
   ([cutover](claude-accounts.md#cutover)).
2. Quit Quota Station from its menu. On a Mac, move
   `/Applications/Quota Station.app` to the Trash (or run
   `brew uninstall --cask quota-station`). On Windows, open Settings › Apps ›
   Installed apps (Apps & features on Windows 10), then `…` next to Quota
   Station › `Uninstall`.
3. Optionally, remove its data. On a Mac:
   `~/Library/Application Support/com.shin315.quota-station/` (settings, the
   Claude accounts' folder, the Antigravity index and quota readings, history,
   notifications and `oauth-client.json`), and the app's own Keychain items,
   services `com.shin315.quota-station.claude` and
   `com.shin315.quota-station.antigravity`, in Keychain Access. Remove the
   Claude accounts in the app (all but the one in use) to delete their items;
   Claude Code keeps its own sign-in either way. Sign the Antigravity accounts
   out in the app first to delete those items. Leave the `gemini`/`antigravity`
   item alone: Antigravity.app and `agy` use it.
   On Windows: `%APPDATA%\com.shin315.quota-station\` (settings, accounts,
   quota readings, history, notifications and `oauth-client.json`) and
   `%LOCALAPPDATA%\com.shin315.quota-station\` (what stays on this PC,
   including the app's own keys, sealed by Windows); deleting both folders
   removes them. Claude Code keeps its own sign-in either way. Leave the
   `gemini:antigravity` credential in Credential Manager alone: Antigravity and
   `agy` use it.

The older switcher's rotation file is shared with that switcher and stays.
