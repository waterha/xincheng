use crate::library;
use serde::Serialize;
use std::{
    collections::HashSet,
    fs, io,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{ipc::Response, State};

const STORE: &str = ".xincheng";
#[derive(Default)]
pub struct Access(Mutex<HashSet<PathBuf>>);

impl Access {
    pub fn allow(&self, path: PathBuf) {
        self.0.lock().unwrap().insert(path);
    }
    pub fn check(&self, path: &Path) -> Result<(), String> {
        if !self.0.lock().unwrap().contains(path) {
            return Err("请重新选择文件夹".into());
        }
        Ok(())
    }
}

#[cfg(windows)]
fn picker(window: &tauri::Window, creating: bool) -> windows::core::Result<Option<PathBuf>> {
    use windows::{
        core::{w, HRESULT},
        Win32::{System::Com::*, UI::Shell::*},
    };
    // Synchronous Tauri commands run on the WebView's STA thread.
    unsafe {
        let dialog: IFileOpenDialog =
            CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
        dialog.SetOptions(
            dialog.GetOptions()?
                | FOS_PICKFOLDERS
                | FOS_FORCEFILESYSTEM
                | FOS_PATHMUSTEXIST
                | FOS_NOCHANGEDIR,
        )?;
        dialog.SetTitle(if creating {
            w!("选择保存位置 · 将在此处新建书名文件夹")
        } else {
            w!("选择一本书的文件夹")
        })?;
        if let Err(e) = dialog.Show(window.hwnd().ok()) {
            if e.code() == HRESULT::from_win32(1223) {
                return Ok(None);
            }
            return Err(e);
        }
        let name = dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
        let text = name.to_string();
        CoTaskMemFree(Some(name.0.cast()));
        Ok(Some(PathBuf::from(text?)))
    }
}

#[tauri::command]
pub fn pick_folder(
    window: tauri::Window,
    access: State<'_, Access>,
    creating: bool,
) -> Result<Option<PathBuf>, String> {
    #[cfg(windows)]
    {
        let selected = picker(&window, creating).map_err(|e| e.to_string())?;
        if let Some(path) = &selected {
            access.allow(path.clone());
        }
        Ok(selected)
    }
    #[cfg(not(windows))]
    Err("请在 Windows 桌面版使用文件夹功能".into())
}

fn is_link(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        meta.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    meta.is_symlink()
}

fn storage(root: &Path) -> io::Result<PathBuf> {
    let dir = root.join(STORE);
    let m = dir.symlink_metadata()?;
    if !m.is_dir() || is_link(&m) {
        return Err(io::Error::other("书籍目录无效"));
    }
    for file in ["library.json", "library.lock"] {
        match dir.join(file).symlink_metadata() {
            Ok(m) if is_link(&m) || !m.is_file() => return Err(io::Error::other("书籍文件无效")),
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
            _ => {}
        }
    }
    Ok(dir)
}

pub fn project_dir(access: &Access, root: &Path) -> Result<PathBuf, String> {
    access.check(root)?;
    storage(root).map_err(|e| format!("无法访问书籍文件夹 {}，{e}", root.display()))
}

fn create(root: &Path, name: Option<&str>, data: &str) -> io::Result<PathBuf> {
    let folder = if let Some(name) = name {
        if name.is_empty()
            || name.trim() != name
            || name.ends_with('.')
            || name
                .chars()
                .any(|c| c.is_control() || r#"\/:*?"<>|"#.contains(c))
        {
            return Err(io::Error::other("书名不能用作文件夹名称，请修改书名"));
        }
        let path = root.join(name);
        fs::create_dir(&path).map_err(|e| {
            if e.kind() == io::ErrorKind::AlreadyExists {
                io::Error::other("已有同名文件或文件夹，请换一个位置或书名")
            } else {
                e
            }
        })?;
        path
    } else {
        root.to_owned()
    };
    // Initialize only a new storage directory. Source manuscripts are read-only.
    let dir = folder.join(STORE);
    let result = fs::create_dir(&dir).and_then(|_| {
        let saved = library::commit_project(&dir, "", data);
        if !matches!(saved, Ok(true)) {
            let _ = fs::remove_file(dir.join("library.lock"));
            let _ = fs::remove_dir(&dir);
            return Err(saved
                .err()
                .unwrap_or_else(|| io::Error::other("书籍已存在")));
        }
        Ok(())
    });
    if result.is_err() && name.is_some() {
        let _ = fs::remove_dir(&folder);
    }
    result.map(|_| folder)
}

#[tauri::command]
pub async fn create_project(
    access: State<'_, Access>,
    path: PathBuf,
    name: Option<String>,
    data: String,
) -> Result<PathBuf, String> {
    access.check(&path)?;
    let folder =
        tauri::async_runtime::spawn_blocking(move || create(&path, name.as_deref(), &data))
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;
    access.allow(folder.clone());
    Ok(folder)
}

#[derive(Serialize)]
struct Source {
    volume: String,
    title: String,
    body: String,
}

fn decode(bytes: &[u8]) -> io::Result<String> {
    if bytes.starts_with(&[0xff, 0xfe]) || bytes.starts_with(&[0xfe, 0xff]) {
        let convert = if bytes[0] == 0xff {
            u16::from_le_bytes
        } else {
            u16::from_be_bytes
        };
        let words: Vec<_> = bytes[2..]
            .chunks_exact(2)
            .map(|p| convert([p[0], p[1]]))
            .collect();
        if bytes.len() % 2 == 0 {
            if let Ok(text) = String::from_utf16(&words) {
                return Ok(text);
            }
        }
    } else if !bytes.contains(&0) {
        if let Ok(text) = std::str::from_utf8(bytes) {
            return Ok(text.trim_start_matches('\u{feff}').to_owned());
        }
        #[cfg(windows)]
        unsafe {
            use windows::Win32::Globalization::{MultiByteToWideChar, MB_ERR_INVALID_CHARS};
            let mut text = vec![0; bytes.len()];
            let n = MultiByteToWideChar(54936, MB_ERR_INVALID_CHARS, bytes, Some(&mut text));
            if n > 0 {
                if let Ok(text) = String::from_utf16(&text[..n as usize]) {
                    return Ok(text);
                }
            }
        }
    }
    Err(io::Error::other("请将文件转换为 UTF-8 文本"))
}

fn collect(dir: &Path, volume: &str, out: &mut Vec<Source>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        let meta = path.symlink_metadata()?;
        if is_link(&meta) || path.file_name().unwrap().to_string_lossy().starts_with('.') {
            continue;
        }
        if meta.is_dir() && volume.is_empty() {
            collect(&path, &path.file_name().unwrap().to_string_lossy(), out)?;
        } else if meta.is_file()
            && matches!(
                path.extension()
                    .and_then(|v| v.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase()
                    .as_str(),
                "txt" | "md" | "markdown"
            )
        {
            let body = decode(&fs::read(&path)?)
                .map_err(|e| io::Error::other(format!("{}，{e}", path.display())))?;
            out.push(Source {
                volume: volume.to_owned(),
                title: path.file_stem().unwrap().to_string_lossy().into_owned(),
                body,
            });
        }
    }
    Ok(())
}

fn inspect(path: &Path, allow_import: bool) -> io::Result<Vec<u8>> {
    if !allow_import || path.join(STORE).try_exists()? {
        let dir = storage(path)?;
        let data = library::shelf(&dir)?;
        if data == b"null" {
            return Err(io::Error::other("书籍文件缺失，请检查 .xincheng 目录"));
        }
        return Ok(data);
    }
    let mut files = Vec::new();
    collect(path, "", &mut files)?;
    if files.is_empty() {
        return Err(io::Error::other(
            "未找到星程书籍或 TXT、Markdown 章节，请选择书籍所在的文件夹",
        ));
    }
    Ok(serde_json::to_vec(&files)?)
}

#[tauri::command]
pub async fn read_folder(
    access: State<'_, Access>,
    path: PathBuf,
    allow_import: bool,
) -> Result<Response, String> {
    access.check(&path)?;
    tauri::async_runtime::spawn_blocking(move || inspect(&path, allow_import))
        .await
        .map_err(|e| e.to_string())?
        .map(Response::new)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn show_folder(access: State<'_, Access>, path: PathBuf) -> Result<(), String> {
    access.check(&path)?;
    if !path.is_dir() {
        return Err("书籍文件夹已移动或无法访问".into());
    }
    std::process::Command::new("explorer.exe")
        .arg(path)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn decode_chinese_text() {
        assert_eq!(decode(b"\xef\xbb\xbfabc").unwrap(), "abc");
        assert_eq!(decode(&[0xff, 0xfe, 0x2d, 0x4e]).unwrap(), "中");
        #[cfg(windows)]
        assert_eq!(decode(&[0xd6, 0xd0, 0xce, 0xc4]).unwrap(), "中文");
        assert!(decode(b"a\0b").is_err());
    }

    #[test]
    fn import_is_read_only_and_project_creation_never_replaces_a_folder() {
        let root = std::env::temp_dir().join(format!(
            "xc-folder-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root).unwrap();
        let data = r#"{"lib":{"books":[{"id":"book","volumes":[]}]},"revision":"a"}"#;
        assert!(inspect(&root, true).is_err());
        assert!(create(&root, Some("../other"), data).is_err());
        let folder = create(&root, Some("星河"), data).unwrap();
        assert!(create(&root, Some("星河"), data).is_err());
        assert!(create(&root, Some("无效"), "{}").is_err());
        assert!(!root.join("无效").exists());
        let standalone: Value = serde_json::from_slice(&inspect(&folder, false).unwrap()).unwrap();
        assert_eq!(standalone["lib"]["books"][0]["id"], "book");
        let vol = root.join("第一卷");
        fs::create_dir(&vol).unwrap();
        fs::write(vol.join("归途.MD"), "# 归途\n").unwrap();
        fs::write(root.join("序章.txt"), "序").unwrap();
        fs::write(root.join("跳过.json"), "{}").unwrap();
        let list: Vec<Value> = serde_json::from_slice(&inspect(&root, true).unwrap()).unwrap();
        assert_eq!(list.len(), 2);
        assert!(list
            .iter()
            .any(|x| x["title"] == "归途" && x["volume"] == "第一卷" && x["body"] == "# 归途\n"));
        assert!(!root.join(STORE).exists());
        create(&root, None, data).unwrap();
        assert!(create(&root, None, data).is_err());
        assert_eq!(fs::read_to_string(vol.join("归途.MD")).unwrap(), "# 归途\n");
        assert_eq!(
            inspect(&root, true).unwrap(),
            inspect(&folder, false).unwrap()
        );
        fs::remove_dir_all(root).unwrap();
    }
}
