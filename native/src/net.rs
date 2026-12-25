use super::*;
use std::{ffi::c_void, ptr::null};
use url::Url;
use windows_sys::Win32::Networking::WinHttp::*;

pub fn exact(p: &V) -> bool {
    p["exact"]
        .as_bool()
        .unwrap_or(p["protocol"].is_null() && !s(&p["endpoint"]).is_empty())
}
fn validate(raw: &str) -> Res<Url> {
    let u = Url::parse(raw.trim()).map_err(|_| "请填写完整 API 地址")?;
    let local = matches!(u.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if u.host_str().is_none()
        || !(u.scheme() == "https" || local && u.scheme() == "http")
        || u.password().is_some()
        || !u.username().is_empty()
        || u.fragment().is_some()
        || u.query_pairs().any(|(k, _)| {
            ["key", "token", "auth", "password", "secret", "signature"]
                .iter()
                .any(|w| k.to_lowercase().contains(w))
        })
    {
        return Err("请使用 HTTPS 或本机的 HTTP 地址，勿在地址中填写凭据。".into());
    }
    Ok(u)
}
pub fn address(p: &V, list: bool) -> Res<Url> {
    let mut u = validate(s(&p["endpoint"]))?;
    if exact(p) && !list {
        return Ok(u);
    }
    let mut path = u.path().trim_end_matches('/').to_owned();
    for suffix in ["/chat/completions", "/messages", "/responses", "/models"] {
        if path.ends_with(suffix) {
            path.truncate(path.len() - suffix.len());
            break;
        }
    }
    let protocol = s(&p["protocol"]);
    if protocol == "gemini" {
        if !path.ends_with("/v1beta") && !path.ends_with("/v1") {
            path += "/v1beta"
        }
        path += "/models";
        if !list {
            let m = s(&p["model"]).trim().trim_start_matches("models/");
            if m.contains(['/', '?', '#', '\\']) || m.is_empty() {
                return Err("请检查 Gemini 模型名".into());
            }
            path += &format!("/{m}:generateContent");
        }
    } else {
        if path.is_empty()
            || protocol == "anthropic" && !path.ends_with("/v1")
            || u.host_str() == Some("text.novelai.net") && path == "/oa"
        {
            path += "/v1"
        }
        path += if list {
            "/models"
        } else {
            match protocol {
                "responses" => "/responses",
                "anthropic" => "/messages",
                _ => "/chat/completions",
            }
        };
    }
    u.set_path(&path);
    Ok(u)
}
struct Handle(*mut c_void);
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            WinHttpCloseHandle(self.0);
        }
    }
}
fn ok(b: bool) -> Res<()> {
    if b {
        Ok(())
    } else {
        Err(format!(
            "连接失败，请检查服务地址或网络。{}",
            std::io::Error::last_os_error()
        ))
    }
}
fn handle(ptr: *mut c_void) -> Res<Handle> {
    ok(!ptr.is_null())?;
    Ok(Handle(ptr))
}
fn request(u: Url, protocol: &str, key: &str, body: Option<&V>, limit: usize) -> Res<Vec<u8>> {
    let k = key.trim();
    if k.chars().any(char::is_control) {
        return Err("密钥格式错误".into());
    }
    let method = if body.is_some() { "POST" } else { "GET" };
    let mut headers = String::from("Content-Type: application/json\r\n");
    if protocol == "anthropic" {
        headers += "anthropic-version: 2023-06-01\r\n"
    }
    if !k.is_empty() {
        headers += match protocol {
            "anthropic" => "x-api-key: ",
            "gemini" => "x-goog-api-key: ",
            _ => "Authorization: Bearer ",
        };
        headers += k;
        headers += "\r\n"
    }
    let raw = body.map(|v| v.to_string()).unwrap_or_default();
    let host = u.host_str().ok_or("缺少域名")?;
    unsafe {
        let session = handle(WinHttpOpen(
            wide("Xincheng/1.0").as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ))?;
        WinHttpSetTimeouts(session.0, 10000, 15000, 30000, 120000);
        let conn = handle(WinHttpConnect(
            session.0,
            wide(host).as_ptr(),
            u.port_or_known_default().unwrap(),
            0,
        ))?;
        let req = handle(WinHttpOpenRequest(
            conn.0,
            wide(method).as_ptr(),
            wide(&u[url::Position::BeforePath..]).as_ptr(),
            null(),
            null(),
            null(),
            if u.scheme() == "https" {
                WINHTTP_FLAG_SECURE
            } else {
                0
            },
        ))?;
        let policy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
        ok(WinHttpSetOption(
            req.0,
            WINHTTP_OPTION_REDIRECT_POLICY,
            &policy as *const _ as _,
            4,
        ) != 0)?;
        let flags = WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_AUTHENTICATION;
        ok(WinHttpSetOption(
            req.0,
            WINHTTP_OPTION_DISABLE_FEATURE,
            &flags as *const _ as _,
            4,
        ) != 0)?;
        ok(WinHttpSendRequest(
            req.0,
            wide(&headers).as_ptr(),
            u32::MAX,
            if raw.is_empty() {
                null()
            } else {
                raw.as_ptr() as _
            },
            raw.len() as u32,
            raw.len() as u32,
            0,
        ) != 0)?;
        ok(WinHttpReceiveResponse(req.0, null_mut()) != 0)?;
        let mut status = 0u32;
        let mut len = 4;
        ok(WinHttpQueryHeaders(
            req.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            &mut status as *mut _ as _,
            &mut len,
            null_mut(),
        ) != 0)?;
        if !(200..300).contains(&status) {
            let hint = match status {
                401 | 403 => "请检查 API Key 与模型权限",
                429 => "请检查额度或稍后再试",
                404 => "请检查服务地址和模型名称",
                _ => "请检查协议、服务状态和模型参数",
            };
            return Err(format!("HTTP {status} · {hint}"));
        }
        let mut out = vec![];
        let mut buf = [0u8; 16384];
        let mut n = 0;
        loop {
            ok(WinHttpReadData(req.0, buf.as_mut_ptr() as _, buf.len() as u32, &mut n) != 0)?;
            if n == 0 {
                break;
            }
            if out.len() + n as usize > limit {
                return Err("响应内容过大".into());
            }
            out.extend_from_slice(&buf[..n as usize]);
        }
        Ok(out)
    }
}
fn call(p: &V, k: &str, body: Option<&V>) -> Res<V> {
    let raw = request(
        address(p, body.is_none())?,
        s(&p["protocol"]),
        k,
        body,
        16 * 1024 * 1024,
    )?;
    serde_json::from_slice(&raw).map_err(|_| "请检查协议，接口未返回 JSON 数据。".into())
}
pub fn models(p: &V, key: &str) -> Res<String> {
    let data = call(p, key, None)?;
    let mut items = vec![];
    let list = if data.is_array() {
        &data
    } else if data["data"].is_array() {
        &data["data"]
    } else {
        &data["models"]
    };
    for x in arr(list) {
        if x["supportedGenerationMethods"].is_array()
            && !arr(&x["supportedGenerationMethods"])
                .iter()
                .any(|t| s(t) == "generateContent")
        {
            continue;
        }
        let id = [&x["id"], &x["name"], x]
            .into_iter()
            .map(s)
            .find(|t| !t.is_empty())
            .unwrap_or("")
            .trim_start_matches("models/");
        if !id.is_empty() {
            items.push(json!({"id":id,"context":x.get("context_length").or(x.get("inputTokenLimit")),"capacity":x.get("max_output_tokens").or(x.get("outputTokenLimit"))}))
        }
    }
    if items.is_empty() {
        return Err("没有可用模型，可手动填写模型名称".into());
    }
    Ok(V::Array(items).to_string())
}
fn payload(p: &V, sys: &str, prompt: &str) -> Res<V> {
    let m = s(&p["model"]).trim();
    if m.is_empty() {
        return Err("请先到偏好设置配置模型。".into());
    }
    let kind = s(&p["protocol"]);
    let effort = s(&p["reasoning"]);
    let mut max = ["maxTokens", "capacity", "catalogCapacity"]
        .iter()
        .map(|k| num(&p[*k]))
        .filter(|x| *x > 0)
        .min();
    if kind == "anthropic" && num(&p["maxTokens"]) == 0 {
        max = Some(max.unwrap_or(4096).min(4096))
    }
    let context = [num(&p["context"]), num(&p["catalogContext"])]
        .into_iter()
        .find(|v| *v > 0);
    if let Some(n) = context {
        let used = (sys
            .chars()
            .chain(prompt.chars())
            .map(|c| if c.is_ascii() { 1 } else { 4 })
            .sum::<usize>()
            / 4)
            + 12;
        if used >= n {
            return Err("输入预计超过上下文窗口，请调整窗口或减少输入。".into());
        }
        max = max.map(|m| m.min(n - used));
    }
    let user = json!({"role":"user","content":prompt});
    let mut v = match kind {
        "responses" => json!({"model":m,"instructions":sys,"input":[user],"store":false}),
        "anthropic" => json!({"model":m,"system":sys,"messages":[user]}),
        "gemini" => {
            json!({"systemInstruction":{"parts":[{"text":sys}]},"contents":[{"role":"user","parts":[{"text":prompt}]}],"generationConfig":{}})
        }
        _ => json!({"model":m,"messages":[{"role":"system","content":sys},user]}),
    };
    if !effort.is_empty() {
        match kind {
            "responses" => v["reasoning"] = json!({"effort":effort}),
            "chat" => v["reasoning_effort"] = json!(effort),
            _ => {}
        }
    }
    let opts = if kind == "gemini" {
        &mut v["generationConfig"]
    } else {
        &mut v
    };
    if let Ok(t) = text(&p["temperature"]).parse::<f64>() {
        opts["temperature"] = json!(t)
    }
    if let Some(limit) = max {
        let k = match kind {
            "gemini" => "maxOutputTokens",
            "responses" => "max_output_tokens",
            "anthropic" => "max_tokens",
            _ if !effort.is_empty()
                || m.starts_with("gpt-5")
                || m.starts_with("o3")
                || m.starts_with("o1") =>
            {
                "max_completion_tokens"
            }
            _ => "max_tokens",
        };
        opts[k] = json!(limit)
    }
    Ok(v)
}
pub fn generate(p: &V, key: &str, sys: &str, prompt: &str) -> Res<String> {
    let data = call(p, key, Some(&payload(p, sys, prompt)?))?;
    let answer: String = match s(&p["protocol"]) {
        "gemini" => arr(&data["candidates"][0]["content"]["parts"])
            .iter()
            .filter(|x| !yes(&x["thought"]))
            .map(|x| s(&x["text"]))
            .collect(),
        "anthropic" => arr(&data["content"])
            .iter()
            .filter(|x| s(&x["type"]) == "text")
            .map(|x| s(&x["text"]))
            .collect(),
        "responses" if !s(&data["output_text"]).is_empty() => s(&data["output_text"]).into(),
        "responses" => arr(&data["output"])
            .iter()
            .flat_map(|x| arr(&x["content"]))
            .filter(|x| s(&x["type"]) == "output_text")
            .map(|x| s(&x["text"]))
            .collect(),
        _ => s(&data["choices"][0]["message"]["content"]).into(),
    };
    if answer.trim().is_empty() {
        Err("未返回有效文本，请检查模型、容量及协议。".into())
    } else {
        Ok(answer.trim().to_string())
    }
}
pub fn skill(input: &str) -> Res<String> {
    let mut u = validate(input)?;
    let host = u.host_str().unwrap_or("");
    if !matches!(host, "github.com" | "raw.githubusercontent.com") {
        return Err("仅支持公开 GitHub 仓库、目录或文件地址".into());
    }
    let parts = u.path().trim_matches('/').split('/').collect::<Vec<_>>();
    if parts.len() < 2 {
        return Err("请输入仓库地址".into());
    }
    let branch = if host == "github.com" {
        if parts.len() > 3 {
            parts[3..].join("/")
        } else {
            "HEAD".into()
        }
    } else {
        parts[2..].join("/")
    };
    let mut path = format!("/{}/{}/{}", parts[0], parts[1], branch);
    if !path.to_lowercase().ends_with(".md") {
        path += "/SKILL.md"
    }
    u.set_host(Some("raw.githubusercontent.com"))
        .map_err(|_| "地址有误")?;
    u.set_path(&path);
    u.set_query(None);
    let load = |url: Url| -> Res<String> {
        let raw = request(url, "", "", None, 65536)?;
        String::from_utf8(raw).map_err(|_| "请使用 UTF-8 文本".into())
    };
    settings::bundle(&load(u.clone())?, |name| {
        load(u.join(name).map_err(|_| "引用地址无效")?)
    })
}
