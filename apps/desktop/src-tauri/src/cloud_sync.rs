// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Cloud sync commands: pushing and pulling compressed SQLite database
//! snapshots to a user-configured HTTPS endpoint with Bearer authentication.

use std::fs;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use flate2::Compression;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use reqwest::header::CONTENT_TYPE;
use reqwest::{Client, StatusCode, Url};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, State};

use crate::snapshots::{SnapshotError, Storage};

pub const CONFIG_KEY: &str = "cloud_sync:config";

const USER_AGENT: &str = concat!("Moongazer/", env!("CARGO_PKG_VERSION"));
const REQUEST_TIMEOUT: Duration = Duration::from_secs(60);
const INCOMING_DB_FILE: &str = "moongazer.db.incoming";
const OUTGOING_DB_FILE: &str = "moongazer.db.outgoing";
const HEADER_SHA256: &str = "x-sync-sha256";
const HEADER_VERSION: &str = "x-sync-version";
const HEADER_UPDATED_AT: &str = "x-sync-updated-at";

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredConfig {
    #[serde(default)]
    url: String,
    #[serde(default)]
    token: String,
    #[serde(default)]
    last_pushed_at: Option<i64>,
    #[serde(default)]
    last_pulled_at: Option<i64>,
    #[serde(default)]
    last_version: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudSyncConfigView {
    pub url: String,
    pub has_token: bool,
    pub last_pushed_at: Option<i64>,
    pub last_pulled_at: Option<i64>,
    pub last_version: Option<u64>,
    pub mobile: bool,
}

impl From<&StoredConfig> for CloudSyncConfigView {
    fn from(config: &StoredConfig) -> Self {
        Self {
            url: config.url.clone(),
            has_token: !config.token.is_empty(),
            last_pushed_at: config.last_pushed_at,
            last_pulled_at: config.last_pulled_at,
            last_version: config.last_version,
            mobile: cfg!(mobile),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteMeta {
    pub version: u64,
    pub updated_at: i64,
    #[serde(default)]
    pub bytes: u64,
    #[serde(default)]
    pub sha256: String,
    #[serde(default)]
    pub chunks: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncTransferResult {
    pub version: u64,
    pub updated_at: i64,
    pub bytes: u64,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PutSnapshotResponse {
    #[serde(default)]
    version: Option<u64>,
    #[serde(default)]
    updated_at: Option<i64>,
    #[serde(default)]
    bytes: Option<u64>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum CloudSyncError {
    InvalidConfig(String),
    NotConfigured(String),
    Network(String),
    Server(String),
    Integrity(String),
    Storage(String),
}

impl From<SnapshotError> for CloudSyncError {
    fn from(err: SnapshotError) -> Self {
        match err {
            SnapshotError::Storage(message) => Self::Storage(message),
            other => Self::Storage(format!("{other:?}")),
        }
    }
}

#[tauri::command]
pub async fn cloud_sync_config(
    storage: State<'_, Storage>,
) -> Result<CloudSyncConfigView, CloudSyncError> {
    let config = load_config(&storage)?;
    Ok(CloudSyncConfigView::from(&config))
}

#[tauri::command]
pub async fn save_cloud_sync_config(
    storage: State<'_, Storage>,
    url: String,
    token: Option<String>,
) -> Result<CloudSyncConfigView, CloudSyncError> {
    let normalized = normalize_url(&url)?;
    let mut config = if normalized.is_empty() {
        StoredConfig::default()
    } else {
        let mut current = load_config(&storage)?;
        current.url = normalized;
        if let Some(new_token) = token.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            current.token = new_token.to_owned();
        }
        current
    };
    save_config(&storage, &config)?;
    Ok(CloudSyncConfigView::from(&config))
}

#[tauri::command]
pub async fn cloud_sync_remote_meta(
    storage: State<'_, Storage>,
) -> Result<Option<RemoteMeta>, CloudSyncError> {
    let config = require_configured(&storage)?;
    let endpoint = format!("{}/meta", config.url);
    let response = client()?
        .get(&endpoint)
        .bearer_auth(&config.token)
        .send()
        .await
        .map_err(|err| CloudSyncError::Network(err.without_url().to_string()))?;

    match response.status() {
        StatusCode::NOT_FOUND => Ok(None),
        StatusCode::OK => {
            let bytes = response
                .bytes()
                .await
                .map_err(|err| CloudSyncError::Network(err.without_url().to_string()))?;
            let meta: RemoteMeta = serde_json::from_slice(&bytes)
                .map_err(|err| CloudSyncError::Server(format!("invalid meta JSON: {err}")))?;
            Ok(Some(meta))
        }
        status => Err(server_status_error(status, response).await),
    }
}

#[tauri::command]
pub async fn cloud_sync_push(
    app: AppHandle,
    storage: State<'_, Storage>,
) -> Result<SyncTransferResult, CloudSyncError> {
    let mut config = require_configured(&storage)?;
    let cache_dir = cache_dir(&app)?;
    let outgoing = cache_dir.join(OUTGOING_DB_FILE);

    let raw_bytes = {
        storage.backup_to(&outgoing)?;
        let read_res = fs::read(&outgoing);
        let _ = fs::remove_file(&outgoing);
        read_res.map_err(|err| CloudSyncError::Storage(format!("reading backup: {err}")))?
    };

    let gz_bytes = gzip_compress(&raw_bytes)?;
    let sha256 = sha256_hex(&gz_bytes);
    let gz_len = gz_bytes.len() as u64;

    let endpoint = format!("{}/snapshot", config.url);
    let response = client()?
        .put(&endpoint)
        .bearer_auth(&config.token)
        .header(CONTENT_TYPE, "application/gzip")
        .header(HEADER_SHA256, &sha256)
        .body(gz_bytes)
        .send()
        .await
        .map_err(|err| CloudSyncError::Network(err.without_url().to_string()))?;

    if !response.status().is_success() {
        return Err(server_status_error(response.status(), response).await);
    }

    let header_version = parse_header_u64(response.headers(), HEADER_VERSION);
    let header_updated_at = parse_header_i64(response.headers(), HEADER_UPDATED_AT);
    let body = response
        .bytes()
        .await
        .map_err(|err| CloudSyncError::Network(err.without_url().to_string()))?;
    let parsed = if body.is_empty() {
        PutSnapshotResponse::default()
    } else {
        serde_json::from_slice::<PutSnapshotResponse>(&body).unwrap_or_default()
    };

    let now = now_ms();
    let version = parsed
        .version
        .or(header_version)
        .unwrap_or_else(|| config.last_version.unwrap_or(0).saturating_add(1));
    let updated_at = parsed.updated_at.or(header_updated_at).unwrap_or(now);
    let bytes = parsed.bytes.unwrap_or(gz_len);

    config.last_pushed_at = Some(now);
    config.last_version = Some(version);
    save_config(&storage, &config)?;

    tracing::info!(version, bytes, "cloud sync push finished");
    Ok(SyncTransferResult {
        version,
        updated_at,
        bytes,
    })
}

#[tauri::command]
pub async fn cloud_sync_pull(
    app: AppHandle,
    storage: State<'_, Storage>,
) -> Result<SyncTransferResult, CloudSyncError> {
    let mut config = require_configured(&storage)?;
    let endpoint = format!("{}/snapshot", config.url);
    let response = client()?
        .get(&endpoint)
        .bearer_auth(&config.token)
        .send()
        .await
        .map_err(|err| CloudSyncError::Network(err.without_url().to_string()))?;

    if !response.status().is_success() {
        return Err(server_status_error(response.status(), response).await);
    }

    let expected_sha256 = response
        .headers()
        .get(HEADER_SHA256)
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned);
    let header_version = parse_header_u64(response.headers(), HEADER_VERSION);
    let header_updated_at = parse_header_i64(response.headers(), HEADER_UPDATED_AT);

    let gz_bytes = response
        .bytes()
        .await
        .map_err(|err| CloudSyncError::Network(err.without_url().to_string()))?;

    if let Some(expected) = expected_sha256 {
        let actual = sha256_hex(&gz_bytes);
        if !expected.trim().eq_ignore_ascii_case(&actual) {
            return Err(CloudSyncError::Integrity(
                "snapshot SHA-256 mismatch".to_owned(),
            ));
        }
    }

    let raw_bytes = gzip_decompress(&gz_bytes)?;
    let cache_dir = cache_dir(&app)?;
    let incoming = cache_dir.join(INCOMING_DB_FILE);
    let _ = fs::remove_file(&incoming);
    fs::write(&incoming, &raw_bytes)
        .map_err(|err| CloudSyncError::Storage(format!("writing incoming database: {err}")))?;

    let replace_res = storage.replace_db(&incoming);
    let _ = fs::remove_file(&incoming);
    replace_res?;

    let now = now_ms();
    let version = header_version.unwrap_or(0);
    let updated_at = header_updated_at.unwrap_or(now);
    let bytes = gz_bytes.len() as u64;

    config.last_pulled_at = Some(now);
    if let Some(v) = header_version {
        config.last_version = Some(v);
    }
    save_config(&storage, &config)?;

    tracing::info!(version, bytes, "cloud sync pull finished");
    Ok(SyncTransferResult {
        version,
        updated_at,
        bytes,
    })
}

fn load_config(storage: &Storage) -> Result<StoredConfig, CloudSyncError> {
    let Some(raw) = storage.read_setting(CONFIG_KEY)? else {
        return Ok(StoredConfig::default());
    };
    serde_json::from_str(&raw)
        .map_err(|err| CloudSyncError::Storage(format!("invalid cloud sync config: {err}")))
}

fn save_config(storage: &Storage, config: &StoredConfig) -> Result<(), CloudSyncError> {
    let json = serde_json::to_string(config)
        .map_err(|err| CloudSyncError::Storage(format!("serializing cloud sync config: {err}")))?;
    storage.set_setting(CONFIG_KEY, &json)?;
    Ok(())
}

fn require_configured(storage: &Storage) -> Result<StoredConfig, CloudSyncError> {
    let config = load_config(storage)?;
    if config.url.is_empty() {
        return Err(CloudSyncError::NotConfigured(
            "cloud sync URL is not configured".to_owned(),
        ));
    }
    if config.token.is_empty() {
        return Err(CloudSyncError::NotConfigured(
            "cloud sync token is not configured".to_owned(),
        ));
    }
    Ok(config)
}

fn normalize_url(raw: &str) -> Result<String, CloudSyncError> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    let parsed = Url::parse(trimmed)
        .map_err(|err| CloudSyncError::InvalidConfig(format!("invalid URL: {err}")))?;
    let valid_scheme = match parsed.scheme() {
        "https" => true,
        "http" => matches!(parsed.host_str(), Some("localhost" | "127.0.0.1")),
        _ => false,
    };
    if !valid_scheme {
        return Err(CloudSyncError::InvalidConfig(
            "URL must use https:// (or http://localhost / http://127.0.0.1)".to_owned(),
        ));
    }
    Ok(trimmed.to_owned())
}

fn client() -> Result<Client, CloudSyncError> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    Client::builder()
        .user_agent(USER_AGENT)
        .timeout(REQUEST_TIMEOUT)
        .build()
        .map_err(|err| CloudSyncError::Network(err.to_string()))
}

fn cache_dir(app: &AppHandle) -> Result<PathBuf, CloudSyncError> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|err| CloudSyncError::Storage(format!("resolving cache dir: {err}")))?;
    fs::create_dir_all(&dir)
        .map_err(|err| CloudSyncError::Storage(format!("creating cache dir: {err}")))?;
    Ok(dir)
}

fn gzip_compress(bytes: &[u8]) -> Result<Vec<u8>, CloudSyncError> {
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder
        .write_all(bytes)
        .and_then(|()| encoder.finish())
        .map_err(|err| CloudSyncError::Storage(format!("compressing snapshot: {err}")))
}

fn gzip_decompress(bytes: &[u8]) -> Result<Vec<u8>, CloudSyncError> {
    let mut out = Vec::new();
    GzDecoder::new(bytes)
        .read_to_end(&mut out)
        .map_err(|err| CloudSyncError::Integrity(format!("decompressing snapshot: {err}")))?;
    Ok(out)
}

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn parse_header_u64(headers: &reqwest::header::HeaderMap, name: &str) -> Option<u64> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .and_then(|text| text.trim().parse().ok())
}

fn parse_header_i64(headers: &reqwest::header::HeaderMap, name: &str) -> Option<i64> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .and_then(|text| text.trim().parse().ok())
}

async fn server_status_error(
    status: StatusCode,
    response: reqwest::Response,
) -> CloudSyncError {
    let detail = response
        .text()
        .await
        .ok()
        .map(|text| text.trim().to_owned())
        .filter(|text| !text.is_empty());
    match detail {
        Some(msg) => CloudSyncError::Server(format!("HTTP {}: {msg}", status.as_u16())),
        None => CloudSyncError::Server(format!("HTTP {}", status.as_u16())),
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| {
            i64::try_from(elapsed.as_millis()).unwrap_or(i64::MAX)
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn url_validation_accepts_https_and_local_http_and_strips_slashes() {
        assert_eq!(normalize_url("  ").unwrap(), "");
        assert_eq!(
            normalize_url(" https://sync.example.com/ ").unwrap(),
            "https://sync.example.com"
        );
        assert_eq!(
            normalize_url("http://localhost:8787/").unwrap(),
            "http://localhost:8787"
        );
        assert_eq!(
            normalize_url("http://127.0.0.1:8787").unwrap(),
            "http://127.0.0.1:8787"
        );
        assert!(normalize_url("http://example.com").is_err());
        assert!(normalize_url("http://localhost.example.com").is_err());
        assert!(normalize_url("ftp://sync.example.com").is_err());
    }

    #[test]
    fn gzip_roundtrip_and_sha256_hex_work() {
        let payload = b"moongazer-snapshot-test-bytes";
        let compressed = gzip_compress(payload).unwrap();
        assert_eq!(gzip_decompress(&compressed).unwrap(), payload);
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
