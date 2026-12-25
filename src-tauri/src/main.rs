#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod library;

use std::path::Path;
use tauri::{ipc::Response, Manager};

async fn with_library<T: Send + 'static>(
    app: tauri::AppHandle,
    operation: impl FnOnce(&Path) -> std::io::Result<T> + Send + 'static,
) -> Result<T, String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || operation(&dir))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn load_library(app: tauri::AppHandle) -> Result<Response, String> {
    with_library(app, library::shelf).await.map(Response::new)
}

#[tauri::command]
async fn load_manuscript(
    app: tauri::AppHandle,
    revision: String,
    id: String,
) -> Result<Response, String> {
    with_library(app, move |dir| library::manuscript(dir, &revision, &id))
        .await
        .map(Response::new)
}

#[tauri::command]
async fn save_library(
    app: tauri::AppHandle,
    previous: String,
    data: String,
) -> Result<bool, String> {
    with_library(app, move |dir| library::commit(dir, &previous, &data)).await
}

#[cfg(windows)]
fn memory_on_minimize(window: &tauri::Window, event: &tauri::WindowEvent) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows::core::Interface;

    if !matches!(event, tauri::WindowEvent::Resized(_)) {
        return;
    }
    let Some(view) = window.get_webview_window(window.label()) else {
        return;
    };
    let Ok(minimized) = window.is_minimized() else {
        return;
    };
    // Run on the WebView's UI thread. Older runtimes may lack this interface.
    let _ = view.with_webview(move |view| unsafe {
        if let Ok(core) = view
            .controller()
            .CoreWebView2()
            .and_then(|v| v.cast::<ICoreWebView2_19>())
        {
            let _ = core.SetMemoryUsageTargetLevel(if minimized {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            });
        }
    });
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.on_window_event(memory_on_minimize);
    builder
        .invoke_handler(tauri::generate_handler![
            load_library,
            load_manuscript,
            save_library
        ])
        .run(tauri::generate_context!())
        .expect("无法启动星程写作");
}
