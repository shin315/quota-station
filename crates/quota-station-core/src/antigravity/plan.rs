// SPDX-FileCopyrightText: 2026 Shin315
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

//! The Google AI plan of each account the app logs in: the paid tier
//! `loadCodeAssist` names (`g1-pro-tier`, `g1-ultra-tier`), kept beside the
//! quota cache in `antigravity/plans.json` with when it was read. No email
//! and no token is in the file, only the app's account ids.
//!
//! The quota read asks `loadCodeAssist` again when the plan is older than
//! [`MAX_AGE_MS`] ([`super::quota::read_account`]). An account whose plan
//! was never read shows none rather than a guess. A failed ask keeps the
//! last plan and is not repeated within the hour ([`tried`]), so a
//! throttling Google is asked for the plan once an hour at most.

use std::collections::BTreeMap;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use super::cloud_code::PaidTier;
use super::index;
use crate::app_dir::AppDir;

/// Under the app's `antigravity/` folder.
pub const FILE: &str = "plans.json";
/// A plan read longer ago than this is read again with the next quota read.
pub const MAX_AGE_MS: i64 = 60 * 60 * 1000;

/// One account's plan as Google last named it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    /// Google's id of the paid tier; `None` when Google named none.
    pub tier: Option<String>,
    /// Google's name for it, `Google AI Ultra`.
    pub name: Option<String>,
    /// Unix milliseconds.
    pub read_at: i64,
}

impl Plan {
    /// `pro` or `ultra`, the badge the windows show; `None` for any other
    /// tier, or none.
    pub fn badge(&self) -> Option<&'static str> {
        badge(self.tier.as_deref()?)
    }
}

/// `pro` for Google AI Pro, `ultra` for Google AI Ultra, from the tier's
/// id; `None` for a tier the app does not know.
pub fn badge(tier: &str) -> Option<&'static str> {
    let tier = tier.to_ascii_lowercase();
    let words: Vec<&str> = tier.split(|c: char| !c.is_ascii_alphanumeric()).collect();
    if words.contains(&"ultra") {
        Some("ultra")
    } else if words.contains(&"pro") {
        Some("pro")
    } else {
        None
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct File {
    #[serde(default)]
    accounts: BTreeMap<String, Plan>,
}

pub fn path(app: &AppDir) -> PathBuf {
    index::dir(app).join(FILE)
}

/// The file as it is: empty when there is none, or when what is there is
/// not a plans file (it is written anew). An error when it cannot be read,
/// so a write does not drop the other accounts' plans.
fn load_file(app: &AppDir) -> std::io::Result<File> {
    match app.read_to_string(&path(app)) {
        Ok(text) => Ok(serde_json::from_str(&text).unwrap_or_default()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(File::default()),
        Err(e) => Err(e),
    }
}

fn store(app: &AppDir, file: &File) -> std::io::Result<()> {
    let text = serde_json::to_string_pretty(file).map_err(std::io::Error::other)?;
    app.write_private(&path(app), &text)
}

/// Every account's plan, by the app's account id.
pub fn load(app: &AppDir) -> BTreeMap<String, Plan> {
    load_file(app).unwrap_or_default().accounts
}

/// The account's plan was not asked for within [`MAX_AGE_MS`] of `now_ms`.
pub fn due(app: &AppDir, id: &str, now_ms: i64) -> bool {
    load(app)
        .get(id)
        .is_none_or(|p| now_ms < p.read_at || now_ms.saturating_sub(p.read_at) >= MAX_AGE_MS)
}

/// Keeps what `loadCodeAssist` named for the account at `now_ms`.
pub fn save(app: &AppDir, id: &str, tier: Option<&PaidTier>, now_ms: i64) -> std::io::Result<()> {
    let mut file = load_file(app)?;
    let plan = Plan {
        tier: tier.map(|t| t.id.clone()),
        name: tier.and_then(|t| t.name.clone()),
        read_at: now_ms,
    };
    file.accounts.insert(id.to_string(), plan);
    store(app, &file)
}

/// `loadCodeAssist` did not answer for the plan at `now_ms`: the last plan
/// stays, and it is not asked for again within [`MAX_AGE_MS`].
pub fn tried(app: &AppDir, id: &str, now_ms: i64) -> std::io::Result<()> {
    let mut file = load_file(app)?;
    let plan = file.accounts.entry(id.to_string()).or_insert(Plan {
        tier: None,
        name: None,
        read_at: now_ms,
    });
    plan.read_at = now_ms;
    store(app, &file)
}

/// Forgets the account's plan, at logout.
pub fn remove(app: &AppDir, id: &str) -> std::io::Result<()> {
    let mut file = load_file(app)?;
    if file.accounts.remove(id).is_none() {
        return Ok(());
    }
    store(app, &file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_badge_is_read_from_the_tier_id() {
        assert_eq!(badge("g1-pro-tier"), Some("pro"));
        assert_eq!(badge("g1-ultra-tier"), Some("ultra"));
        assert_eq!(badge("G1-ULTRA-TIER"), Some("ultra"));
        assert_eq!(badge("free-tier"), None);
        assert_eq!(badge("standard-tier"), None);
        assert_eq!(badge("g1-professional"), None, "a whole word only");
    }

    #[test]
    fn a_plan_is_kept_by_account_and_read_again_after_an_hour() {
        let root = std::env::temp_dir().join(format!("qs-plan-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let app = AppDir::new(&root);
        assert!(due(&app, "a", 1_000));
        let ultra = PaidTier { id: "g1-ultra-tier".into(), name: Some("Google AI Ultra".into()) };
        save(&app, "a", Some(&ultra), 1_000).unwrap();
        save(&app, "b", None, 1_000).unwrap();
        let plans = load(&app);
        assert_eq!(plans["a"].badge(), Some("ultra"));
        assert_eq!(plans["a"].name.as_deref(), Some("Google AI Ultra"));
        assert_eq!(plans["b"].badge(), None);
        assert!(!due(&app, "a", 1_000 + MAX_AGE_MS - 1));
        assert!(due(&app, "a", 1_000 + MAX_AGE_MS));
        assert!(due(&app, "a", 999), "a clock set back reads it again");
        tried(&app, "a", 5_000).unwrap();
        assert_eq!(load(&app)["a"].badge(), Some("ultra"), "a failed ask keeps the plan");
        assert!(!due(&app, "a", 5_000 + MAX_AGE_MS - 1), "and is not repeated within the hour");
        tried(&app, "c", 5_000).unwrap();
        assert_eq!(load(&app)["c"].badge(), None);
        assert!(!due(&app, "c", 5_001));
        remove(&app, "a").unwrap();
        assert!(!load(&app).contains_key("a"));
        assert!(load(&app).contains_key("b"));
        let far_past = Plan { tier: None, name: None, read_at: i64::MIN };
        let text = serde_json::to_string(&File { accounts: [("d".to_string(), far_past)].into() })
            .unwrap();
        std::fs::write(path(&app), text).unwrap();
        assert!(due(&app, "d", i64::MAX), "no overflow");
        let text = std::fs::read_to_string(path(&app)).unwrap();
        assert!(!text.contains('@'), "no email in the file");
        let _ = std::fs::remove_dir_all(&root);
    }
}
