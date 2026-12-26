#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod folders;
mod library;

use std::path::{Path, PathBuf};
use tauri::{ipc::Response, Manager};

#[cfg(windows)]
mod network;
#[cfg(windows)]
use network::api_request;

async fn with_library<T: Send + 'static>(
    app: tauri::AppHandle,
    path: Option<PathBuf>,
    operation: impl FnOnce(&Path) -> std::io::Result<T> + Send + 'static,
) -> Result<T, String> {
    let dir = if let Some(root) = path {
        folders::project_dir(&app.state::<folders::Access>(), &root)?
    } else {
        app.path().app_local_data_dir().map_err(|e| e.to_string())?
    };
    tauri::async_runtime::spawn_blocking(move || operation(&dir))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn load_library(app: tauri::AppHandle) -> Result<Response, String> {
    let data = with_library(app.clone(), None, library::shelf).await?;
    let saved: serde_json::Value = serde_json::from_slice(&data).map_err(|e| e.to_string())?;
    if let Some(links) = saved["lib"]["folders"].as_array() {
        for link in links {
            if let Some(path) = link["path"].as_str() {
                app.state::<folders::Access>().allow(path.into());
            }
        }
    }
    Ok(Response::new(data))
}

#[tauri::command]
async fn load_manuscript(
    app: tauri::AppHandle,
    revision: String,
    id: String,
    path: Option<PathBuf>,
) -> Result<Response, String> {
    with_library(app, path, move |dir| {
        library::manuscript(dir, &revision, &id)
    })
    .await
    .map(Response::new)
}

#[tauri::command]
async fn save_library(
    app: tauri::AppHandle,
    previous: String,
    data: String,
    path: Option<PathBuf>,
) -> Result<bool, String> {
    let project = path.is_some();
    with_library(app, path, move |dir| {
        if project {
            library::commit_project(dir, &previous, &data)
        } else {
            library::commit(dir, &previous, &data)
        }
    })
    .await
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
        .manage(folders::Access::default())
        .invoke_handler(tauri::generate_handler![
            folders::pick_folder,
            folders::create_project,
            folders::read_folder,
            folders::show_folder,
            load_library,
            load_manuscript,
            save_library,
            #[cfg(windows)]
            api_request
        ])
        .run(tauri::generate_context!())
        .expect("无法启动星程写作");
}
