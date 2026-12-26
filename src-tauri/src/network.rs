#[cfg(windows)]
#[tauri::command]
pub async fn api_request(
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

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn default_uses_system_proxy_and_manual_proxy_is_explicit() {
        use windows::Win32::Networking::WinHttp::*;
        assert_eq!(access_type(false), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY);
        assert_eq!(access_type(true), WINHTTP_ACCESS_TYPE_NAMED_PROXY);
    }

    #[test]
    fn windows_errors_retain_action_and_actual_network_cause() {
        let error =
            windows::core::Error::from_hresult(windows::core::HRESULT(0x80072efd_u32 as i32));
        let message = network_error("发送请求失败", error);
        assert!(message.contains("12029"));
        assert!(message.contains("代理"));
        assert!(!message.contains("CORS"));
    }

    #[test]
    #[ignore = "uses the locally configured API for a read-only model list request"]
    fn live_saved_api_connection() {
        let root = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap());
        let saved: serde_json::Value = serde_json::from_slice(
            &std::fs::read(root.join("com.waterha.xincheng/library.json")).unwrap(),
        )
        .unwrap();
        let profile = &saved["lib"]["ai"]["profiles"][0];
        let endpoint = profile["endpoint"].as_str().unwrap().trim_end_matches('/');
        let url = format!("{endpoint}/v1/models");
        let mut headers = std::collections::HashMap::new();
        headers.insert(
            "Authorization".into(),
            format!("Bearer {}", profile["apiKey"].as_str().unwrap()),
        );
        let result = winhttp_request(url, "GET".into(), headers, None, None).unwrap();
        assert_eq!(
            result["status"].as_u64(),
            Some(200),
            "model list HTTP status: {}",
            result["status"]
        );
        let body: serde_json::Value =
            serde_json::from_str(result["body"].as_str().unwrap()).unwrap();
        assert!(body["data"].as_array().is_some());
    }

    #[test]
    #[ignore = "sends a short OK test using the locally configured Responses API"]
    fn live_saved_responses_connection() {
        let root = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap());
        let saved: serde_json::Value = serde_json::from_slice(
            &std::fs::read(root.join("com.waterha.xincheng/library.json")).unwrap(),
        )
        .unwrap();
        let profile = &saved["lib"]["ai"]["profiles"][0];
        assert_eq!(profile["protocol"], "responses");
        let endpoint = profile["endpoint"].as_str().unwrap().trim_end_matches('/');
        let mut headers = std::collections::HashMap::new();
        headers.insert(
            "Authorization".into(),
            format!("Bearer {}", profile["apiKey"].as_str().unwrap()),
        );
        headers.insert("Content-Type".into(), "application/json".into());
        let payload = serde_json::json!({"model": profile["model"], "input": [{"role": "user", "content": "请只回复 OK。"}], "store": false, "max_output_tokens": 128});
        let result = winhttp_request(
            format!("{endpoint}/v1/responses"),
            "POST".into(),
            headers,
            Some(payload.to_string()),
            None,
        )
        .unwrap();
        assert_eq!(
            result["status"].as_u64(),
            Some(200),
            "Responses HTTP status: {}",
            result["status"]
        );
        let body: serde_json::Value =
            serde_json::from_str(result["body"].as_str().unwrap()).unwrap();
        assert!(body["output"].is_array() || body["output_text"].is_string());
    }
}

#[cfg(windows)]
#[derive(serde::Deserialize)]
pub struct ProxyRequest {
    enabled: bool,
    host: String,
    port: u16,
}

#[cfg(windows)]
fn access_type(manual: bool) -> windows::Win32::Networking::WinHttp::WINHTTP_ACCESS_TYPE {
    use windows::Win32::Networking::WinHttp::*;
    if manual {
        WINHTTP_ACCESS_TYPE_NAMED_PROXY
    } else {
        WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY
    }
}

#[cfg(windows)]
fn network_error(action: &str, error: windows::core::Error) -> String {
    let code = error.code().0 as u32 & 0xffff;
    let hint = match code {
        12002 => "请求超时，请检查服务连接或代理是否已启动",
        12007 => "域名解析失败，请检查网络和 DNS",
        12029 => "无法连接服务，请检查网络或系统代理是否已启动",
        12030 | 12031 => "连接被服务器或代理中断",
        12175 => "TLS 证书验证失败，请检查系统时间和证书",
        _ => "Windows 网络请求失败",
    };
    format!("{action}：{hint}（WinHTTP {code}）")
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
            access_type(proxy_w.is_some()),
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
            return Err(network_error(
                "初始化请求失败",
                windows::core::Error::from_thread(),
            ));
        }
        let result = (|| {
            WinHttpSetTimeouts(session, 10000, 10000, 30000, 120000)
                .map_err(|e| network_error("设置网络超时失败", e))?;
            let connection = WinHttpConnect(session, PCWSTR(host_w.as_ptr()), port, 0);
            if connection.is_null() {
                return Err(network_error(
                    "连接服务失败",
                    windows::core::Error::from_thread(),
                ));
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
                return Err(network_error(
                    "创建请求失败",
                    windows::core::Error::from_thread(),
                ));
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
                .map_err(|e| network_error("发送请求失败", e))?;
                WinHttpReceiveResponse(request, std::ptr::null_mut())
                    .map_err(|e| network_error("读取响应失败", e))?;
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
