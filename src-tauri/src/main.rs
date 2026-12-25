#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    fs::{self, File},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use tauri::Manager;

fn library_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_local_data_dir().map_err(|e| e.to_string())
}

fn read_saved(dir: &Path) -> std::io::Result<Option<String>> {
    match fs::read_to_string(dir.join("library.json")) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

#[tauri::command]
fn load_library(app: tauri::AppHandle) -> Result<Option<String>, String> {
    read_saved(&library_dir(&app)?).map_err(|e| e.to_string())
}

fn commit(dir: &Path, previous: &str, data: &str) -> std::io::Result<bool> {
    fs::create_dir_all(dir)?;
    // Serialize revision checks across any concurrently running windows.
    let guard = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join("library.lock"))?;
    guard.lock()?;
    let current = read_saved(dir)?;
    match current {
        Some(text) => {
            let saved: serde_json::Value = serde_json::from_str(&text)?;
            if saved["revision"].as_str() != Some(previous) {
                return Ok(false);
            }
        }
        None if !previous.is_empty() => return Ok(false),
        None => {}
    }
    let next: serde_json::Value = serde_json::from_str(data)?;
    if !next["lib"]["books"].is_array() || next["revision"].as_str().unwrap_or("").is_empty() {
        return Err(std::io::Error::new(ErrorKind::InvalidData, "书库格式有误"));
    }
    let temp = dir.join("library.tmp");
    let mut file = File::create(&temp)?;
    file.write_all(data.as_bytes())?;
    file.sync_all()?;
    drop(file);
    fs::rename(temp, dir.join("library.json"))?;
    Ok(true)
}

#[tauri::command]
async fn save_library(
    app: tauri::AppHandle,
    previous: String,
    data: String,
) -> Result<bool, String> {
    let dir = library_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || commit(&dir, &previous, &data))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_library, save_library])
        .run(tauri::generate_context!())
        .expect("无法启动星程写作");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_last_save_on_conflict_or_malformed_input() {
        let dir = std::env::temp_dir().join(format!(
            "xincheng-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let a = r#"{"revision":"a","lib":{"books":[{"title":"初稿"}]}}"#;
        let b = r#"{"revision":"b","lib":{"books":[]}}"#;
        assert!(commit(&dir, "", a).unwrap());
        assert!(!commit(&dir, "", b).unwrap());
        assert!(commit(&dir, "a", "{}").is_err());
        assert_eq!(read_saved(&dir).unwrap().as_deref(), Some(a));
        assert!(commit(&dir, "a", b).unwrap());
        assert_eq!(read_saved(&dir).unwrap().as_deref(), Some(b));
        fs::remove_file(dir.join("library.lock")).unwrap();
        fs::remove_file(dir.join("library.json")).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
