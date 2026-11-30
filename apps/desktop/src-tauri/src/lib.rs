// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Moongazer app library: window/webview setup, commands, and app-level services.

#[cfg(desktop)]
mod background;
#[cfg(desktop)]
mod capture;
mod cloud_sync;
#[cfg(desktop)]
mod data_location;
mod http;
mod icons;
mod logging;
mod planner;
#[cfg(desktop)]
mod portable;
mod reminders;
mod snapshots;
mod tasks;
mod text;
#[cfg(desktop)]
mod update;
#[cfg(desktop)]
mod update_route;
#[cfg(windows)]
mod webview2;
#[cfg(windows)]
#[expect(
    unsafe_code,
    reason = "the app's one Windows FFI module: dialogs, and auto sync's elevation and pipes"
)]
mod win;
mod wishes;

#[cfg(desktop)]
use anyhow::Context;
use tauri::Manager;
#[cfg(desktop)]
use tauri::Theme;
#[cfg(desktop)]
use tauri::window::Color;
#[cfg(desktop)]
use tauri_plugin_decorum::WebviewWindowExt;

/// `--background` of the dark theme in index.css.
#[cfg(desktop)]
const DARK_BACKGROUND: Color = Color(0x14, 0x1c, 0x30, 0xff);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    if let Some(code) = capture::helper::run_if_asked() {
        std::process::exit(code);
    }
    text::init();

    // Any panic ends the app with a dialog on Windows. Most startup failures
    // (the window, the webview, the log directory) are panics inside Tauri,
    // and a panic in a background thread would otherwise leave a half-working
    // app behind. Only decoding may fail alone: auto sync then shows it as
    // interrupted.
    #[cfg(desktop)]
    {
        let default_hook = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |info| {
            default_hook(info);
            if std::thread::current().name() == Some(capture::DECODER_THREAD) {
                tracing::error!(
                    message = info.payload_as_str().unwrap_or(""),
                    "decoding panicked"
                );
                return;
            }
            tracing::error!(%info, "panicked");
            // The location is a path on the build machine; it goes to the log only.
            fatal(info.payload_as_str().unwrap_or("unknown error"));
        }));
    }

    #[cfg(windows)]
    if !webview2::check() {
        return;
    }

    #[cfg(desktop)]
    let portable_dir = portable::detect();
    #[cfg(desktop)]
    let mut context = tauri::generate_context!();
    #[cfg(mobile)]
    let context = tauri::generate_context!();

    #[cfg(desktop)]
    let (location, is_portable, mode) = {
        let location = match &portable_dir {
            Some(dir) => {
                portable::apply(&mut context, dir);
                portable::remove_old_exe();
                Some(data_location::DataLocation::fixed(
                    dir.join(portable::DATA_DIR),
                ))
            }
            None => data_location::resolve(&mut context),
        };
        let is_portable = portable_dir.is_some();
        let mode = portable::Mode {
            portable: is_portable,
            replaceable: portable_dir.as_deref().is_some_and(portable::writable),
        };
        (location, is_portable, mode)
    };

    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder
        // First, so a second launch only shows the running app and goes away.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            background::show_main(app);
        }))
        .plugin(tauri_plugin_decorum::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(mode)
        .manage(update::Pending::default());

    #[cfg(desktop)]
    let icons = icons::Icons::new().unwrap_or_else(|err| fatal(&err.to_string()));
    #[cfg(mobile)]
    let icons = match icons::Icons::new() {
        Ok(icons) => icons,
        Err(err) => {
            tracing::error!(error = %err, "initializing icons failed");
            return;
        }
    };

    let builder = builder
        .manage(icons)
        .register_asynchronous_uri_scheme_protocol(icons::SCHEME, icons::protocol)
        .setup(move |app| {
            let guard = logging::init(&app.path().app_log_dir()?)?;
            app.manage(guard);
            let data = app.path().app_local_data_dir()?;
            #[cfg(desktop)]
            {
                app.manage(
                    location.unwrap_or_else(|| data_location::DataLocation::fixed(data.clone())),
                );
                app.manage(snapshots::Storage::open(data));
                let window = app
                    .get_webview_window("main")
                    .context("the main window is missing")?;
                // Frameless window with title bar buttons drawn in the page (see
                // AppShell). Hovering maximize opens Snap Layouts by simulating
                // Win+Z, which the user accepted knowingly.
                window.create_overlay_titlebar()?;
                // The window starts hidden (tauri.conf.json), so with a dark
                // system theme it never shows WebView2's white default.
                if window.theme()? == Theme::Dark {
                    window.set_background_color(Some(DARK_BACKGROUND))?;
                }
                window.show()?;
                background::tray(app.handle())?;
                background::on_notification_click(app.handle())?;
                app.manage(capture::service::AutoSync::spawn(
                    app.handle(),
                    window.hwnd().ok().map(|hwnd| hwnd.0 as isize),
                ));
                tracing::info!(
                    version = %app.package_info().version,
                    portable = is_portable,
                    "started"
                );
            }
            #[cfg(mobile)]
            {
                app.manage(snapshots::Storage::open(data));
                tracing::info!(
                    version = %app.package_info().version,
                    mobile = true,
                    "started"
                );
            }
            Ok(())
        });

    #[cfg(desktop)]
    let builder = builder
        .on_window_event(background::on_window_event)
        .invoke_handler(tauri::generate_handler![
            background::notify,
            background::set_language,
            background::set_close_quits,
            snapshots::import_snapshot,
            snapshots::keep_snapshot,
            snapshots::delete_snapshot,
            snapshots::delete_account,
            snapshots::list_snapshots,
            snapshots::snapshot_export,
            snapshots::session_timeline,
            data_location::data_dir,
            data_location::plan_data_dir,
            data_location::move_data_dir,
            snapshots::open_data_dir,
            snapshots::open_log_dir,
            snapshots::open_homepage,
            snapshots::open_group_chat,
            snapshots::open_video_search,
            snapshots::open_travelers_tales,
            planner::planner_data,
            planner::save_planner_data,
            tasks::tasks_data,
            tasks::save_tasks_data,
            reminders::reminders_data,
            reminders::save_reminders_data,
            wishes::wish_records,
            wishes::refile_wishes,
            wishes::read_wish_file,
            wishes::import_wish_file,
            wishes::export_wish_file,
            wishes::reveal_file,
            wishes::open_uigf,
            icons::prefetch_icons,
            icons::stop_icon_prefetch,
            update::app_info,
            update::check_update,
            update_route::probe_update_sources,
            update::download_update,
            update::install_update,
            cloud_sync::cloud_sync_config,
            cloud_sync::save_cloud_sync_config,
            cloud_sync::cloud_sync_remote_meta,
            cloud_sync::cloud_sync_push,
            cloud_sync::cloud_sync_pull,
            capture::service::capture_status,
            capture::service::capture_changes,
            capture::service::capture_start,
            capture::service::capture_stop,
            capture::service::capture_save_now,
            capture::settings::sync_settings,
            capture::settings::set_sync_auto_start,
            capture::settings::set_wish_auto_read,
            capture::settings::sync_grant,
            capture::settings::set_sync_grant,
        ]);

    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        set_language,
        app_info,
        snapshots::import_snapshot,
        snapshots::keep_snapshot,
        snapshots::delete_snapshot,
        snapshots::delete_account,
        snapshots::list_snapshots,
        snapshots::snapshot_export,
        snapshots::session_timeline,
        snapshots::open_data_dir,
        snapshots::open_log_dir,
        snapshots::open_homepage,
        snapshots::open_group_chat,
        snapshots::open_video_search,
        snapshots::open_travelers_tales,
        planner::planner_data,
        planner::save_planner_data,
        tasks::tasks_data,
        tasks::save_tasks_data,
        reminders::reminders_data,
        reminders::save_reminders_data,
        wishes::wish_records,
        wishes::refile_wishes,
        wishes::read_wish_file,
        wishes::import_wish_file,
        wishes::export_wish_file,
        wishes::reveal_file,
        wishes::open_uigf,
        icons::prefetch_icons,
        icons::stop_icon_prefetch,
        cloud_sync::cloud_sync_config,
        cloud_sync::save_cloud_sync_config,
        cloud_sync::cloud_sync_remote_meta,
        cloud_sync::cloud_sync_push,
        cloud_sync::cloud_sync_pull,
    ]);

    match builder.build(context) {
        Ok(app) => app.run(|_app, _event| {
            #[cfg(desktop)]
            if let tauri::RunEvent::Exit = _event {
                on_exit(_app);
            }
        }),
        #[cfg(desktop)]
        Err(err) => fatal(&err.to_string()),
        #[cfg(mobile)]
        Err(err) => tracing::error!(error = %err, "building app failed"),
    }
}

#[cfg(mobile)]
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    portable: bool,
    updates_enabled: bool,
    updates_in_place: bool,
    test_build: bool,
    mobile: bool,
}

#[cfg(mobile)]
#[tauri::command]
fn app_info(app: tauri::AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        portable: false,
        updates_enabled: false,
        updates_in_place: false,
        test_build: false,
        mobile: true,
    }
}

#[cfg(mobile)]
#[tauri::command]
fn set_language(english: bool) {
    text::set_english(english);
}

/// The app is exiting (not on a fatal error or an installer update, which
/// exit at once; the capture mode then sees its pipe close and exits too).
#[cfg(desktop)]
fn on_exit(app: &tauri::AppHandle) {
    if let Some(sync) = app.try_state::<capture::service::AutoSync>() {
        sync.shutdown();
    }
}

/// Shows the error and exits. The release build has no console, so the
/// dialog is the only trace the user sees.
#[cfg(windows)]
fn fatal(detail: &str) -> ! {
    let text = text::text();
    win::error_box(text.app_name, &format!("{}\n{detail}", text.fatal_error));
    std::process::exit(1)
}

#[cfg(all(desktop, not(windows)))]
fn fatal(detail: &str) -> ! {
    tracing::error!(detail, "fatal error");
    std::process::exit(1)
}
