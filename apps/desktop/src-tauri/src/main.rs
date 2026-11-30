// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Moongazer desktop binary entry point.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    moongazer_lib::run();
}
