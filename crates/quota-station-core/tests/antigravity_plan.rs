// SPDX-FileCopyrightText: 2026 Shin315
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

//! Each Antigravity account's plan and its Gemini windows from each model's
//! quota: the plan `loadCodeAssist` names, kept beside the quota cache and
//! read again once an hour; `retrieveUserQuota`'s Gemini buckets, which give
//! the five-hour or the weekly window by their reset. Against a local fake
//! Google, a fake `security` and temporary app folders: nothing here
//! reaches Google or the Keychain.
#![cfg(feature = "antigravity-accounts")]

mod common;

use common::google::{
    FakeBrowser, FakeGoogle, Home, Script, EMAIL, LOAD_CODE_ASSIST, MODELS, SUMMARY, USER_QUOTA,
};
use common::temp_dir;
use quota_station_core::antigravity::index::{self, AccountIndex, AccountSummary};
use quota_station_core::antigravity::quota::{self, Outcome, ReadError};
use quota_station_core::antigravity::version::{AntigravityApp, Identity};
use quota_station_core::antigravity::{export, listing, login, plan};
use quota_station_core::app_dir::AppDir;
use quota_station_core::detail;
use quota_station_core::quota::{iso, Provider, ProviderId, Response};
use quota_station_core::snapshot::{LineKind, Snapshot};
use serde_json::{json, Value};
use time::{Duration, OffsetDateTime};

/// 2026-01-16 07:20 UTC, the fixtures' clock.
const NOW_MS: i64 = 1_768_548_000_000;
const MIN: i64 = 60_000;
const HOUR: i64 = 60 * MIN;

fn no_antigravity() -> Identity {
    AntigravityApp::at(temp_dir("agy-plan-none").join("Antigravity IDE.app")).identity()
}

fn log_in(home: &Home, google: &FakeGoogle, now_ms: i64) -> String {
    let endpoints = google.endpoints();
    let deps = home.deps(&endpoints);
    let now = move || now_ms / 1000;
    let flow = login::prepare(&deps).unwrap();
    let wait = std::time::Duration::from_secs(20);
    login::complete(&deps, flow, &FakeBrowser::following(), wait, &now).unwrap().id
}

fn read(home: &Home, google: &FakeGoogle, id: &str, now_ms: i64) -> Result<Outcome, ReadError> {
    let (endpoints, hosts, identity) = (google.endpoints(), google.hosts(), no_antigravity());
    let login = home.deps(&endpoints);
    let deps = quota::Deps { login: &login, hosts: &hosts, identity: &identity };
    quota::read_account(&deps, id, now_ms)
}

fn ends(google: &FakeGoogle) -> Vec<String> {
    google.cloud_code().iter().map(|r| r.path.rsplit('/').next().unwrap().to_string()).collect()
}

/// The plan the Antigravity row lists for the first account.
fn listed_plan(app: &AppDir) -> Option<String> {
    let now = OffsetDateTime::from_unix_timestamp(NOW_MS / 1000).unwrap();
    let mut row = Provider::failed(ProviderId::Agy, "unavailable", "agy is not running");
    listing::attach(&mut row, app, now);
    let report = Response::new(now, vec![row]);
    let snapshot = Snapshot::build(None, Some(&report));
    let listed = report.primary("agy").unwrap().agy_accounts.as_ref().unwrap();
    assert_eq!(snapshot.agy.accounts[0].plan, listed.accounts[0].plan);
    listed.accounts[0].plan.clone()
}

#[test]
fn the_plan_is_read_with_the_quota_kept_beside_it_and_read_again_after_an_hour() {
    let home = Home::new("agy-plan-read");
    let google = FakeGoogle::start(Script::default());
    let id = log_in(&home, &google, NOW_MS);
    google.clear();

    assert_eq!(read(&home, &google, &id, NOW_MS), Ok(Outcome::Read));
    let kept = plan::load(&home.app);
    assert_eq!(kept[&id].tier.as_deref(), Some("g1-ultra-tier"));
    assert_eq!(kept[&id].name.as_deref(), Some("Fixture Ultra"));
    assert_eq!(kept[&id].read_at, NOW_MS);
    let text = std::fs::read_to_string(plan::path(&home.app)).unwrap();
    assert!(!text.contains(EMAIL) && !text.contains("fake-access"), "{text}");
    assert_eq!(listed_plan(&home.app).as_deref(), Some("ultra"));

    // Within the hour the token has its project and the plan is young.
    google.clear();
    read(&home, &google, &id, NOW_MS + 30 * MIN).unwrap();
    assert_eq!(ends(&google), [MODELS, SUMMARY, USER_QUOTA]);

    // After it, loadCodeAssist is asked again, for the plan only.
    google.clear();
    google.set(|s| {
        s.load_code_assist.1 = s.load_code_assist.1.replace("g1-ultra-tier", "g1-pro-tier")
    });
    read(&home, &google, &id, NOW_MS + HOUR).unwrap();
    assert_eq!(ends(&google), [LOAD_CODE_ASSIST, MODELS, SUMMARY, USER_QUOTA]);
    assert_eq!(listed_plan(&home.app).as_deref(), Some("pro"));

    // A plan Google does not answer for leaves the last one, reads the
    // quota, and is not asked for again within the hour.
    google.clear();
    google.set(|s| s.load_code_assist = (503, "{}".into()));
    assert_eq!(read(&home, &google, &id, NOW_MS + 3 * HOUR), Ok(Outcome::Read));
    assert_eq!(ends(&google), [LOAD_CODE_ASSIST, MODELS, SUMMARY, USER_QUOTA]);
    assert_eq!(listed_plan(&home.app).as_deref(), Some("pro"));
    assert_eq!(plan::load(&home.app)[&id].read_at, NOW_MS + 3 * HOUR);
    google.clear();
    read(&home, &google, &id, NOW_MS + 3 * HOUR + 2 * MIN).unwrap();
    assert_eq!(ends(&google), [MODELS, SUMMARY, USER_QUOTA]);

    // A paid tier the app does not know, or none, shows no plan.
    google.set(|s| s.load_code_assist = (200, r#"{"currentTier":{"id":"free-tier"}}"#.into()));
    read(&home, &google, &id, NOW_MS + 5 * HOUR).unwrap();
    assert_eq!(plan::load(&home.app)[&id].tier, None);
    assert_eq!(listed_plan(&home.app), None);

    // Signing out forgets it.
    let endpoints = google.endpoints();
    login::logout(&home.deps(&endpoints), &id).unwrap();
    assert!(plan::load(&home.app).is_empty());
}

#[test]
fn a_failed_model_quota_call_leaves_it_out_and_keeps_the_reading() {
    let home = Home::new("agy-plan-user-quota");
    let google = FakeGoogle::start(Script { user_quota: (500, "{}".into()), ..Script::default() });
    let id = log_in(&home, &google, NOW_MS);
    assert_eq!(read(&home, &google, &id, NOW_MS), Ok(Outcome::Read));
    let record = export::read(&home.app, EMAIL).unwrap();
    assert!(record.payload.get("quota_summary").is_some());
    assert!(record.payload.get("user_quota").is_none());

    google.set(|s| s.user_quota = (200, common::google::cloud_code("retrieve-user-quota")));
    read(&home, &google, &id, NOW_MS + 2 * MIN).unwrap();
    let record = export::read(&home.app, EMAIL).unwrap();
    assert_eq!(record.payload["user_quota"]["buckets"][1]["modelId"], "gemini-fixture-flash");
}

// ===== Gemini from each model's quota =====

const ACCOUNT: &str = "someone@example.com";

/// A reading whose summary has only the Claude/GPT buckets, with
/// `retrieveUserQuota`'s Gemini buckets at `buckets`.
fn third_party_only(buckets: Value) -> Value {
    json!({
        "models": {},
        "quota_summary": { "groups": [{
            "displayName": "Claude and GPT models",
            "buckets": [
                { "bucketId": "3p-weekly", "window": "weekly", "remainingFraction": 0.11 },
                { "bucketId": "3p-5h", "window": "5h", "remainingFraction": 0.23 }
            ]
        }]},
        "user_quota": { "buckets": buckets },
    })
}

fn gemini(model: &str, left: Option<f64>, reset: &str) -> Value {
    let mut bucket = json!({ "modelId": model, "resetTime": reset });
    if let Some(left) = left {
        bucket["remainingFraction"] = json!(left);
    }
    bucket
}

/// The Antigravity section of the windows for one account read at `at`
/// with `payload`, with agy not running.
fn section(tag: &str, payload: Value, at: OffsetDateTime) -> Snapshot {
    let app = AppDir::new(temp_dir(tag).join("app"));
    let mut index = AccountIndex::new();
    index.accounts.push(AccountSummary {
        id: index::account_id(ACCOUNT),
        email: ACCOUNT.into(),
        name: Some("Vũ Hoàng".into()),
        created_at: 0,
        last_used: 0,
        rotation_paused: false,
    });
    index::save(&app, &index).unwrap();
    let ms = (at.unix_timestamp_nanos() / 1_000_000) as i64;
    export::write(&app, ACCOUNT, None, payload, ms).unwrap();
    let mut row = Provider::failed(ProviderId::Agy, "unavailable", "agy is not running");
    listing::attach(&mut row, &app, at);
    let report = Response::new(at, vec![row]);
    let mut snapshot = Snapshot::build(None, Some(&report));
    let details = listing::details(&app, Some(&report));
    detail::apply_agy(&mut snapshot.agy, &details, Some(at));
    snapshot
}

fn gemini_lines(snapshot: &Snapshot) -> Vec<(LineKind, Option<f64>)> {
    snapshot.agy.accounts[0]
        .windows
        .iter()
        .filter(|l| matches!(l.kind, LineKind::GeminiSession | LineKind::GeminiWeek))
        .map(|l| (l.kind, l.percent.map(|p| (p * 100.0).round() / 100.0)))
        .collect()
}

#[test]
fn a_reset_within_five_hours_is_the_session_and_a_later_one_the_week() {
    let at = OffsetDateTime::now_utc();
    let soon = iso(at + Duration::hours(2));
    let later = iso(at + Duration::days(3));
    let flash = |left, reset: &str| gemini("gemini-3-flash", left, reset);
    let sonar = |left, reset: &str| gemini("gemini-4-hydrogen-sonar", left, reset);

    let session = third_party_only(json!([flash(Some(0.69), &soon), sonar(Some(0.69), &soon)]));
    let s = section("agy-pq-5h", session, at);
    assert_eq!(gemini_lines(&s), [(LineKind::GeminiSession, Some(69.0))]);

    let week = third_party_only(json!([flash(Some(0.0126), &later), sonar(Some(0.0126), &later)]));
    let s = section("agy-pq-week", week, at);
    assert_eq!(gemini_lines(&s), [(LineKind::GeminiWeek, Some(1.0))]);
    assert_eq!(s.agy.accounts[0].windows[0].resets_at.as_deref(), Some(later.as_str()));

    // Google leaves out a fraction of zero.
    let spent = third_party_only(json!([flash(None, &later), sonar(None, &later)]));
    assert_eq!(
        gemini_lines(&section("agy-pq-zero", spent, at)),
        [(LineKind::GeminiWeek, Some(0.0))]
    );

    // Models that disagree, or one model alone, give no number.
    let apart = third_party_only(json!([flash(Some(0.69), &soon), sonar(Some(0.5), &soon)]));
    assert!(gemini_lines(&section("agy-pq-apart", apart, at)).is_empty());
    let alone = third_party_only(json!([sonar(Some(0.01), &later)]));
    assert!(gemini_lines(&section("agy-pq-alone", alone, at)).is_empty());

    // A reset past a week, or past already, is no window.
    let far = iso(at + Duration::days(9));
    let odd = third_party_only(json!([flash(Some(0.5), &far), sonar(Some(0.5), &far)]));
    assert!(gemini_lines(&section("agy-pq-far", odd, at)).is_empty());
    let past = iso(at - Duration::minutes(1));
    let gone = third_party_only(json!([flash(Some(0.5), &past), sonar(Some(0.5), &past)]));
    assert!(gemini_lines(&section("agy-pq-past", gone, at)).is_empty());

    // Gemini Argon and other models do not count.
    let argon = gemini("gemini-argon-pro", Some(0.2), &soon);
    let tab = json!({ "modelId": "tab_flash_lite_preview", "remainingFraction": 1 });
    let mixed =
        third_party_only(json!([flash(Some(0.69), &soon), sonar(Some(0.69), &soon), argon, tab]));
    assert_eq!(
        gemini_lines(&section("agy-pq-mixed", mixed, at)),
        [(LineKind::GeminiSession, Some(69.0))]
    );

    // A summary that names Gemini wins over the models' quota.
    let mut named = third_party_only(json!([flash(Some(0.1), &soon), sonar(Some(0.1), &soon)]));
    named["quota_summary"]["groups"][0]["buckets"]
        .as_array_mut()
        .unwrap()
        .push(json!({ "bucketId": "gemini-5h", "window": "5h", "remainingFraction": 0.4 }));
    assert_eq!(
        gemini_lines(&section("agy-pq-named", named, at)),
        [(LineKind::GeminiSession, Some(40.0))]
    );
}
