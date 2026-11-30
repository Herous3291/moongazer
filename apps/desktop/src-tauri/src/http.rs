// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Shared HTTP client setup, with Android system CA certificate loading so
//! `rustls-platform-verifier` does not require JNI initialization.

use std::time::Duration;

#[cfg(target_os = "android")]
const ANDROID_CA_DIRS: &[&str] = &[
    "/apex/com.android.conscrypt/cacerts",
    "/system/etc/security/cacerts",
    "/data/misc/user/0/cacerts-added",
];

/// Builds an HTTP client with the ring rustls provider installed and, on
/// Android, system CA certificates loaded from the OS trust directories.
pub fn client(user_agent: &str, timeout: Duration) -> reqwest::Result<reqwest::Client> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let builder = reqwest::Client::builder()
        .user_agent(user_agent)
        .timeout(timeout);
    #[cfg(target_os = "android")]
    let builder = builder.tls_certs_only(android_ca_certs());
    builder.build()
}

#[cfg(target_os = "android")]
fn android_ca_certs() -> Vec<reqwest::Certificate> {
    let mut certs = Vec::new();
    for dir in ANDROID_CA_DIRS {
        let Ok(entries) = std::fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Ok(bytes) = std::fs::read(&path) else {
                continue;
            };
            if let Ok(bundle) = reqwest::Certificate::from_pem_bundle(&bytes) {
                certs.extend(bundle);
            } else if let Ok(cert) = reqwest::Certificate::from_pem(&bytes) {
                certs.push(cert);
            }
        }
    }
    tracing::info!(certs = certs.len(), "loaded Android system CA certs");
    certs
}
