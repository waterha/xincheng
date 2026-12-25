use serde_json::{json, Value as V};
use std::{
    fs::{self, File},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::{Foundation::SYSTEMTIME, System::SystemInformation::GetLocalTime};

pub type Res<T> = Result<T, String>;
pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
pub fn uid() -> String {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    format!(
        "n{:x}-{:x}-{:x}",
        now(),
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    )
}
pub fn today() -> String {
    let mut d = SYSTEMTIME::default();
    unsafe { GetLocalTime(&mut d) };
    format!("{}-{:02}-{:02}", d.wYear, d.wMonth, d.wDay)
}
pub fn s(v: &V) -> &str {
    v.as_str().unwrap_or("")
}
pub fn num(v: &V) -> usize {
    v.as_u64()
        .map(|x| x as usize)
        .or_else(|| s(v).parse().ok())
        .unwrap_or_default()
}
pub fn arr(v: &V) -> &[V] {
    v.as_array().map(Vec::as_slice).unwrap_or(&[])
}
pub fn vec_mut(v: &mut V) -> &mut Vec<V> {
    if !v.is_array() {
        *v = json!([])
    }
    v.as_array_mut().unwrap()
}
pub fn yes(v: &V) -> bool {
    v.as_bool() == Some(true)
}
pub fn text(v: &V) -> String {
    if v.is_number() {
        v.to_string()
    } else if v.is_array() {
        arr(v).iter().map(s).collect::<Vec<_>>().join("、")
    } else {
        s(v).into()
    }
}
pub fn find<'a>(v: &'a V, id: &str) -> &'a V {
    arr(v)
        .iter()
        .find(|x| s(&x["id"]) == id)
        .unwrap_or(&V::Null)
}
pub fn count(v: &V) -> usize {
    s(v).chars().filter(|c| !c.is_whitespace()).count()
}
pub fn chapters(b: &V) -> impl Iterator<Item = &V> {
    arr(&b["volumes"]).iter().flat_map(|v| arr(&v["chapters"]))
}
pub fn words(b: &V) -> usize {
    chapters(b).map(|c| count(&c["body"])).sum()
}
pub fn first(b: &V, i: usize) -> usize {
    1 + arr(&b["volumes"])
        .iter()
        .take(i)
        .map(|v| arr(&v["chapters"]).len())
        .sum::<usize>()
}
pub fn empty_scope() -> V {
    json!({"routes":{},"bindings":{},"templates":{},"skills":[]})
}
pub fn book(title: &str, genre: &str) -> V {
    json!({"id":uid(),"title":title,"genre":genre,"tags":{"themes":[],"roles":[],"plots":[]},"cover":3,"created":now(),"modified":now(),"rules":"","blurb":"","world":"","background":"","cast":[],"volumes":[],"ending":"","tasks":[false,false,false,false],"done":false,"trash":false,"step":0,"volume":"","chapter":""})
}
pub fn chapter() -> V {
    json!({"id":uid(),"title":"","summary":"","body":"","memo":"","checked":false,"versions":[]})
}
pub fn snapshot(c: &mut V) {
    if s(&c["body"]).trim().is_empty() || c["versions"][0]["body"] == c["body"] {
        return;
    }
    let item = json!({"date":now(),"body":c["body"]});
    let history = vec_mut(&mut c["versions"]);
    history.insert(0, item);
    history.truncate(10);
}
pub fn flow(b: &V) -> (usize, String) {
    let full = |x: &V| !s(&x["title"]).trim().is_empty() && !s(&x["summary"]).trim().is_empty();
    for (k, name) in [
        ("title", "书名"),
        ("genre", "主分类"),
        ("rules", "全局写作要求"),
        ("world", "世界观"),
        ("background", "故事背景"),
    ] {
        if s(&b[k]).trim().is_empty() || (k == "genre" && s(&b[k]).trim() == "未分类") {
            return (0, format!("请填写{name}"));
        }
    }
    if arr(&b["cast"]).is_empty() || !arr(&b["cast"]).iter().all(full) {
        return (0, "请补全角色姓名和小传".into());
    }
    let vs = arr(&b["volumes"]);
    if vs.is_empty() || !vs.iter().all(full) {
        return (1, "请建立分卷并填写卷名和本卷走向".into());
    }
    for (i, v) in vs.iter().enumerate() {
        if arr(&v["chapters"]).is_empty() || !arr(&v["chapters"]).iter().all(full) {
            return (2, format!("请补全第 {} 卷的章节名与大纲", i + 1));
        }
    }
    for (i, c) in chapters(b).enumerate() {
        if s(&c["body"]).trim().is_empty() {
            return (3, format!("第 {} 章尚未写完正文", i + 1));
        }
    }
    (4, "可进入完结阶段".into())
}
pub fn manuscript(b: &V) -> String {
    let mut result = format!("《{}》", s(&b["title"]));
    let mut n = 0;
    for (i, v) in arr(&b["volumes"]).iter().enumerate() {
        result += &format!("\n\n第 {} 卷  {}", i + 1, s(&v["title"]));
        for c in arr(&v["chapters"]) {
            n += 1;
            result += &format!("\n\n第 {n} 章  {}\n\n{}", s(&c["title"]), s(&c["body"]));
        }
    }
    result
}
pub fn import(raw: &str) -> Res<V> {
    let file: V =
        serde_json::from_str(raw.trim_start_matches('\u{feff}')).map_err(|_| "无法读取 JSON")?;
    if !matches!(s(&file["format"]), "xincheng-2" | "xincheng-1") {
        return Err("请选择星程书籍备份".into());
    }
    let mut b = file["book"].clone();
    if s(&b["title"]).trim().is_empty() {
        return Err("备份缺少书名".into());
    }
    prepare_book(&mut b)?;
    b["id"] = json!(uid());
    b["trash"] = json!(false);
    b["modified"] = json!(now());
    Ok(b)
}
fn prepare_book(b: &mut V) -> Res<()> {
    if !b["volumes"].is_array() || !b["cast"].is_array() || !b["tasks"].is_array() {
        return Err("书籍格式不完整".into());
    }
    if b["tags"].is_null() {
        b["tags"] = json!({})
    }
    if !b["tags"].is_object() {
        return Err("标签格式错误".into());
    }
    for k in ["themes", "roles", "plots"] {
        let tags = &mut b["tags"][k];
        if tags.is_null() {
            *tags = json!([])
        }
        if !tags.is_array()
            || arr(tags)
                .iter()
                .any(|t| !t.is_string() || s(t).encode_utf16().count() > 32)
        {
            return Err("标签格式错误".into());
        }
    }
    if b["blurb"].is_null() {
        b["blurb"] = json!("")
    }
    let item = |x: &V| x["title"].is_string() && x["summary"].is_string();
    if arr(&b["cast"]).iter().any(|x| !item(x)) {
        return Err("角色格式错误".into());
    }
    for v in vec_mut(&mut b["volumes"]) {
        if !item(v) {
            return Err("卷格式错误".into());
        }
        if !v["chapters"].is_array() && v["arcs"].is_array() {
            if arr(&v["arcs"]).iter().any(|g| !g["chapters"].is_array()) {
                return Err("旧版篇目缺少章节".into());
            }
            let notes = arr(&v["arcs"])
                .iter()
                .map(|g| {
                    [s(&g["title"]), s(&g["summary"])]
                        .into_iter()
                        .filter(|x| !x.is_empty())
                        .collect::<Vec<_>>()
                        .join("：")
                })
                .collect::<Vec<_>>()
                .join("\n\n");
            v["legacyNotes"] = json!(notes);
            let items = arr(&v["arcs"])
                .iter()
                .flat_map(|a| arr(&a["chapters"]))
                .cloned()
                .collect::<Vec<_>>();
            v["chapters"] = V::Array(items);
            v.as_object_mut().unwrap().remove("arcs");
        }
        if !v["chapters"].is_array()
            || arr(&v["chapters"]).iter().any(|c| {
                !item(c)
                    || !c["body"].is_string()
                    || (!c["versions"].is_null() && !c["versions"].is_array())
                    || arr(&c["versions"]).iter().any(|x| !x["body"].is_string())
            })
        {
            return Err("章节格式错误".into());
        }
    }
    while arr(&b["tasks"]).len() < 4 {
        vec_mut(&mut b["tasks"]).push(json!(false))
    }
    Ok(())
}
pub struct Store {
    dir: PathBuf,
    _lock: File,
}
impl Store {
    pub fn open() -> Res<(Self, V)> {
        let base = PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("找不到本地数据目录")?);
        Self::open_at(&base)
    }
    pub fn open_at(base: &Path) -> Res<(Self, V)> {
        let dir = base.join("com.waterha.xincheng.native");
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let lock = File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(dir.join("writer.lock"))
            .map_err(|e| e.to_string())?;
        lock.try_lock()
            .map_err(|_| "原生版已在运行，请切换到已打开的窗口。")?;
        let store = Self { dir, _lock: lock };
        let path = store.dir.join("library.json");
        let old = base.join("com.waterha.xincheng").join("library.json");
        let read = |p: &Path| -> Res<Option<V>> {
            let raw = match fs::read_to_string(p) {
                Ok(data) => data,
                Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
                Err(e) => return Err(e.to_string()),
            };
            let mut file: V =
                serde_json::from_str(&raw).map_err(|_| "书库格式错误，未覆盖文件。")?;
            if !file["lib"]["books"].is_array()
                || !file["lib"]["log"].is_object()
                || !file["lib"]["notes"].is_array()
                || arr(&file["lib"]["notes"]).iter().any(|x| !x.is_object())
            {
                return Err("无法识别书库，未覆盖文件。".into());
            }
            for b in vec_mut(&mut file["lib"]["books"]) {
                prepare_book(b)?;
            }
            Ok(Some(file["lib"].take()))
        };
        let mut lib = match read(&path)? {
            Some(lib) => {
                fs::copy(&path, store.dir.join("previous.json")).map_err(|e| e.to_string())?;
                lib
            }
            None => match read(&old)? {
                Some(lib) => lib,
                None => serde_json::from_str(include_str!("../generated/examples.json")).unwrap(),
            },
        };
        if lib["ai"].is_null() {
            lib["ai"] = json!({"profiles":[{"id":"default","model":lib["model"],"endpoint":lib["endpoint"]}],"global":empty_scope(),"books":{}})
        }
        if arr(&lib["ai"]["profiles"]).is_empty()
            || arr(&lib["ai"]["profiles"]).iter().any(|p| {
                !p.is_object() || s(&p["id"]).is_empty() || s(&p["id"]).contains(['/', '~'])
            })
        {
            return Err("书库模型配置损坏".into());
        }
        for p in vec_mut(&mut lib["ai"]["profiles"]) {
            if p["protocol"].is_null() && s(&p["endpoint"]).is_empty() {
                p["protocol"] = json!("chat")
            }
        }
        if !path.exists() {
            store.save(&lib)?
        }
        Ok((store, lib))
    }
    pub fn save(&self, lib: &V) -> Res<()> {
        let tmp = self.dir.join("library.tmp");
        let save = || -> std::io::Result<()> {
            let mut f = std::io::BufWriter::new(File::create(&tmp)?);
            f.write_all(b"{\"lib\":")?;
            serde_json::to_writer(&mut f, lib)?;
            write!(f, ",\"revision\":\"{}\"}}", uid())?;
            f.flush()?;
            f.get_ref().sync_all()?;
            drop(f);
            fs::rename(&tmp, self.dir.join("library.json"))
        };
        save().map_err(|e| format!("未能保存，原文件未被覆盖。\n{e}"))
    }
}
