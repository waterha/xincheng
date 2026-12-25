#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod folders;
mod library;

use std::path::{Path, PathBuf};
use tauri::{ipc::Response, Manager};

#[cfg(windows)]
#[tauri::command]
async fn api_request(
    url: String,
    method: String,
    headers: std::collections::HashMap<String, String>,
    body: Option<String>,
    proxy: Option<ProxyRequest>,
) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || winhttp_request(url, method, headers, body, proxy))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(windows)]
#[derive(serde::Deserialize)]
struct ProxyRequest {
    enabled: bool,
    host: String,
    port: u16,
}

#[cfg(windows)]
fn winhttp_request(
    url: String,
    method: String,
    headers: std::collections::HashMap<String, String>,
    body: Option<String>,
    proxy: Option<ProxyRequest>,
) -> Result<serde_json::Value, String> {
    use windows::core::PCWSTR;
    use windows::Win32::Networking::WinHttp::*;

    let (secure, authority) = if let Some(rest) = url.strip_prefix("https://") {
        (true, rest)
    } else if let Some(rest) = url.strip_prefix("http://") {
        (false, rest)
    } else {
        return Err("API 地址必须使用 HTTPS。".into());
    };
    let boundary = authority.find(['/', '?', '#']).unwrap_or(authority.len());
    let (authority, tail) = authority.split_at(boundary);
    if authority.is_empty() || authority.contains('@') || tail.contains('#') {
        return Err("API 地址格式无效。".into());
    }
    let (host, port) = if authority.starts_with('[') {
        let end = authority.find(']').ok_or("API 地址中的 IPv6 主机无效。")?;
        let host = &authority[1..end];
        let port = authority[end + 1..]
            .strip_prefix(':')
            .map(str::parse::<u16>)
            .transpose()
            .map_err(|_| "API 端口无效。")?
            .unwrap_or(if secure { 443 } else { 80 });
        (host, port)
    } else if let Some((host, port)) = authority.rsplit_once(':') {
        (host, port.parse::<u16>().map_err(|_| "API 端口无效。")?)
    } else {
        (authority, if secure { 443 } else { 80 })
    };
    if !secure && host != "localhost" && host != "127.0.0.1" && host != "::1" {
        return Err("HTTP 仅允许本机 API 地址。".into());
    }
    let object = if tail.is_empty() {
        "/".to_owned()
    } else if tail.starts_with('?') {
        format!("/{tail}")
    } else {
        tail.to_owned()
    };
    let verb = method.to_uppercase();
    if verb != "GET" && verb != "POST" {
        return Err("不支持的 API 请求方法。".into());
    }
    if headers
        .iter()
        .any(|(name, value)| name.contains(['\r', '\n', ':']) || value.contains(['\r', '\n']))
    {
        return Err("API 请求头格式无效。".into());
    }
    let header_text = headers
        .iter()
        .map(|(name, value)| format!("{name}: {value}\r\n"))
        .collect::<String>();
    let body = body.unwrap_or_default();
    let wide = |text: &str| -> Vec<u16> { text.encode_utf16().chain(std::iter::once(0)).collect() };
    let agent = wide("Xincheng/1.0");
    let host_w = wide(host);
    let verb_w = wide(&verb);
    let object_w = wide(&object);
    let header_w: Vec<u16> = header_text.encode_utf16().collect();
    let proxy = proxy.filter(|value| value.enabled);
    let proxy_host = proxy
        .map(|value| {
            let host = value
                .host
                .trim()
                .trim_start_matches('[')
                .trim_end_matches(']');
            if host.is_empty() || value.port == 0 || host.contains(['/', '@', '\\']) {
                return Err("代理地址或端口无效。".to_owned());
            }
            Ok((host.to_owned(), value.port))
        })
        .transpose()?;
    let proxy_url = proxy_host.map(|(host, port)| {
        if host.contains(':') {
            format!("http://[{host}]:{port}")
        } else {
            format!("http://{host}:{port}")
        }
    });
    let proxy_w = proxy_url.as_deref().map(wide);
    let bypass_w = wide("<local>;localhost;127.*;[::1]");

    unsafe {
        let session = WinHttpOpen(
            PCWSTR(agent.as_ptr()),
            if proxy_w.is_some() {
                WINHTTP_ACCESS_TYPE_NAMED_PROXY
            } else {
                WINHTTP_ACCESS_TYPE_DEFAULT_PROXY
            },
            proxy_w
                .as_ref()
                .map_or(PCWSTR::null(), |value| PCWSTR(value.as_ptr())),
            if proxy_w.is_some() {
                PCWSTR(bypass_w.as_ptr())
            } else {
                PCWSTR::null()
            },
            0,
        );
        if session.is_null() {
            return Err("WinHTTP 初始化失败。".into());
        }
        let result = (|| {
            let connection = WinHttpConnect(session, PCWSTR(host_w.as_ptr()), port, 0);
            if connection.is_null() {
                return Err("连接 API 服务器失败。".into());
            }
            let request = WinHttpOpenRequest(
                connection,
                PCWSTR(verb_w.as_ptr()),
                PCWSTR(object_w.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                std::ptr::null(),
                if secure {
                    WINHTTP_FLAG_SECURE
                } else {
                    WINHTTP_OPEN_REQUEST_FLAGS(0)
                },
            );
            if request.is_null() {
                let _ = WinHttpCloseHandle(connection);
                return Err("创建 API 请求失败。".into());
            }
            let result = (|| {
                WinHttpSendRequest(
                    request,
                    if header_text.is_empty() {
                        None
                    } else {
                        Some(&header_w)
                    },
                    if body.is_empty() {
                        None
                    } else {
                        Some(body.as_ptr() as *const _)
                    },
                    body.len() as u32,
                    body.len() as u32,
                    0,
                )
                .map_err(|e| format!("发送 API 请求失败：{e}"))?;
                WinHttpReceiveResponse(request, std::ptr::null_mut())
                    .map_err(|e| format!("读取 API 响应失败：{e}"))?;
                let mut status = 0u32;
                let mut status_size = std::mem::size_of::<u32>() as u32;
                WinHttpQueryHeaders(
                    request,
                    WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                    PCWSTR::null(),
                    Some(&mut status as *mut _ as *mut _),
                    &mut status_size,
                    std::ptr::null_mut(),
                )
                .map_err(|e| format!("读取 API 状态失败：{e}"))?;
                let mut bytes = Vec::new();
                loop {
                    let mut available = 0u32;
                    WinHttpQueryDataAvailable(request, &mut available)
                        .map_err(|e| format!("读取 API 数据失败：{e}"))?;
                    if available == 0 {
                        break;
                    }
                    let start = bytes.len();
                    bytes.resize(start + available as usize, 0);
                    let mut read = 0u32;
                    WinHttpReadData(
                        request,
                        bytes[start..].as_mut_ptr() as *mut _,
                        available,
                        &mut read,
                    )
                    .map_err(|e| format!("读取 API 数据失败：{e}"))?;
                    bytes.truncate(start + read as usize);
                }
                let text = String::from_utf8_lossy(&bytes).into_owned();
                Ok(serde_json::json!({"status": status, "body": text}))
            })();
            let _ = WinHttpCloseHandle(request);
            let _ = WinHttpCloseHandle(connection);
            result
        })();
        let _ = WinHttpCloseHandle(session);
        result
    }
}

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
