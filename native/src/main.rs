#![windows_subsystem = "windows"]
mod ai;
mod data;
mod net;
mod pages;
mod settings;
#[cfg(test)]
mod tests;
mod ui;
use data::*;
use serde_json::{json, Value as V};
use std::{fs, ptr::null_mut, sync::mpsc::Receiver};
use ui::*;
use windows_sys::Win32::{
    Foundation::*,
    UI::{
        Input::KeyboardAndMouse::{GetKeyState, VK_CONTROL},
        WindowsAndMessaging::*,
    },
};

struct App {
    root: V,
    cat: V,
    db: Store,
    dirty: bool,
    status: String,
    page: &'static str,
    overlay: &'static str,
    back: &'static str,
    bi: usize,
    vi: usize,
    ci: usize,
    ri: usize,
    ni: usize,
    stage: usize,
    section: usize,
    group: usize,
    tag: usize,
    setting: usize,
    profile: usize,
    skill: usize,
    task: usize,
    local: bool,
    history: usize,
    focus: bool,
    show_memo: bool,
    job: Option<Receiver<Res<String>>>,
    job_kind: String,
}
impl App {
    fn new(db: Store, lib: V) -> Self {
        Self {
            root: json!({"tmp":{},"keys":{}}),
            cat: serde_json::from_str(include_str!("../generated/catalog.json")).unwrap(),
            db,
            dirty: false,
            status: "已保存到本机".into(),
            page: "shelf",
            overlay: "",
            back: "",
            bi: 0,
            vi: 0,
            ci: 0,
            ri: 0,
            ni: 0,
            stage: 0,
            section: 0,
            group: 0,
            tag: 0,
            setting: 0,
            profile: 0,
            skill: 0,
            task: 0,
            local: false,
            history: 0,
            focus: false,
            show_memo: false,
            job: None,
            job_kind: String::new(),
        }
        .with_lib(lib)
    }
    fn with_lib(mut self, lib: V) -> Self {
        self.root["lib"] = lib;
        self
    }
    fn lib(&self) -> &V {
        &self.root["lib"]
    }
    fn b(&self) -> &V {
        &self.lib()["books"][self.bi]
    }
    fn v(&self) -> &V {
        &self.b()["volumes"][self.vi]
    }
    fn c(&self) -> &V {
        &self.v()["chapters"][self.ci]
    }
    fn bp(&self) -> String {
        format!("/lib/books/{}", self.bi)
    }
    fn vp(&self) -> String {
        format!("{}/volumes/{}", self.bp(), self.vi)
    }
    fn cp(&self) -> String {
        format!("{}/chapters/{}", self.vp(), self.ci)
    }
    fn rp(&self) -> String {
        format!("{}/cast/{}", self.bp(), self.ri)
    }
    fn value(&self, path: &str) -> &V {
        self.root.pointer(path).unwrap_or(&V::Null)
    }
    fn at(&mut self, path: &str) -> &mut V {
        let mut v = &mut self.root;
        for k in path.trim_start_matches('/').split('/') {
            v = if v.is_array() {
                &mut v[k.parse::<usize>().unwrap()]
            } else {
                &mut v[k]
            };
        }
        v
    }
    fn put(&mut self, path: &str, val: V) {
        if self.value(path) == &val {
            return;
        }
        *self.at(path) = val;
        if path.starts_with("/lib/") {
            self.dirty = true
        }
    }
    fn touch(&mut self, content: bool) {
        let b = &mut self.root["lib"]["books"][self.bi];
        b["modified"] = json!(now());
        if content {
            b["done"] = json!(false)
        }
        self.dirty = true
    }
    fn edit(&mut self, path: &str, val: String) {
        if path.ends_with("/endpoint") && self.value(path).as_str() != Some(&val) {
            self.clear_key()
        }
        if path.ends_with("/model") && path.starts_with("/tmp/prefs/") {
            let p = self.at(&self.pp());
            p["catalogCapacity"] = V::Null;
            p["catalogContext"] = V::Null;
        }
        if let Some((parent, _)) = path.rsplit_once('/') {
            if parent.contains("/templates/") && self.value(parent).is_null() {
                let id = s(&self.cat["tasks"][self.task]["id"]);
                let inherited = self.value("/tmp/prefs/ai/global/templates");
                let template = if inherited[id].is_object() {
                    &inherited[id]
                } else {
                    &self.cat["tasks"][self.task]
                };
                self.put(
                    parent,
                    json!({"role":template["role"],"guidance":template["guidance"]}),
                );
            }
        }
        let value = V::String(val);
        if path.ends_with("/body") && path.contains("/chapters/") {
            let added = count(&value).saturating_sub(count(self.value(path)));
            let day = today();
            let lib = &mut self.root["lib"];
            let log = &mut lib["log"][day];
            *log = json!(num(log).saturating_add(added));
            self.put(&format!("{}/checked", self.cp()), json!(false));
            self.put(&format!("{}/tasks/3", self.bp()), json!(false));
        }
        if path.starts_with("/lib/books/") {
            self.touch(!path.ends_with("/blurb"))
        }
        self.put(path, value)
    }
    fn sync(&mut self, u: &mut Ui) {
        let edits = u.changed();
        let reset = edits.iter().any(|(k, _)| k.ends_with("/endpoint"))
            && !edits.iter().any(|(k, _)| k.starts_with("/keys/"));
        for (k, v) in edits {
            let refresh_body = k.ends_with("/body")
                && k.contains("/chapters/")
                && (yes(&self.c()["checked"])
                    || v.trim().is_empty() != s(&self.c()["body"]).trim().is_empty());
            self.edit(&k, v);
            if k.ends_with("/title") || refresh_body {
                let row = |cmd: &str, i: usize, item: &V| {
                    u.update_row(
                        cmd,
                        i,
                        &format!(
                            "  {}    {}",
                            i + 1,
                            if s(&item["title"]).is_empty() {
                                "未命名"
                            } else {
                                s(&item["title"])
                            }
                        ),
                    )
                };
                if k.starts_with("/tmp/assistant/drafts/") {
                    let a = self.value("/tmp/assistant");
                    let i = num(&a["selected"]);
                    u.update_row(
                        "batchrow",
                        i,
                        &format!(
                            "  第 {} 章    {}",
                            num(&a["start"]) + i,
                            s(&a["drafts"][i]["title"])
                        ),
                    )
                } else if k.starts_with("/lib/notes/") {
                    row("note", self.ni, &self.lib()["notes"][self.ni])
                } else if k.contains("/chapters/") {
                    let idx = first(self.b(), self.vi) + self.vi + self.ci;
                    if let Some((_, _, caption)) = self.chapter_rows().get(idx) {
                        u.update_row("chapter", idx, caption)
                    }
                } else if k.contains("/cast/") {
                    row("cast", self.ri, &self.b()["cast"][self.ri])
                } else if k.contains("/volumes/") {
                    row("volume", self.vi, self.v())
                }
            }
        }
        if reset {
            u.reset_password()
        }
    }
    fn flush(&mut self) -> bool {
        if !self.dirty {
            return true;
        }
        match self.db.save(self.lib()) {
            Ok(()) => {
                self.dirty = false;
                self.status = "已保存到本机".into();
                true
            }
            Err(e) => {
                self.status = e;
                false
            }
        }
    }
    fn book_indices(&self) -> Vec<usize> {
        let q = s(self.value("/tmp/query")).trim().to_lowercase();
        let mut indices = arr(&self.lib()["books"])
            .iter()
            .enumerate()
            .filter(|(_, b)| {
                yes(&b["trash"]) == (self.page == "trash")
                    && (q.is_empty()
                        || format!("{} {} {}", s(&b["title"]), s(&b["genre"]), b["tags"])
                            .to_lowercase()
                            .contains(&q))
            })
            .map(|(i, _)| i)
            .collect::<Vec<_>>();
        indices.sort_by_key(|i| std::cmp::Reverse(num(&self.lib()["books"][*i]["modified"])));
        indices
    }
    fn enter(&mut self) {
        self.page = "book";
        self.overlay = "";
        self.ri = 0;
        self.section = 0;
        self.focus = false;
        self.stage = num(&self.b()["step"]).min(flow(self.b()).0);
        self.vi = arr(&self.b()["volumes"])
            .iter()
            .position(|v| v["id"] == self.b()["volume"])
            .unwrap_or(0);
        self.ci = arr(&self.v()["chapters"])
            .iter()
            .position(|c| c["id"] == self.b()["chapter"])
            .unwrap_or(0);
        self.touch(false);
    }
    fn remember(&mut self) {
        let (v, c) = (
            s(&self.v()["id"]).to_string(),
            s(&self.c()["id"]).to_string(),
        );
        let b = &mut self.root["lib"]["books"][self.bi];
        b["step"] = json!(self.stage);
        b["volume"] = json!(v);
        b["chapter"] = json!(c);
        self.dirty = true
    }
    fn chapter_rows(&self) -> Vec<(usize, usize, String)> {
        let mut rows = vec![];
        let mut n = 0;
        for (i, v) in arr(&self.b()["volumes"]).iter().enumerate() {
            rows.push((i, 0, format!("  第 {} 卷   {}", i + 1, s(&v["title"]))));
            for (j, c) in arr(&v["chapters"]).iter().enumerate() {
                n += 1;
                rows.push((
                    i,
                    j,
                    format!(
                        "     {}  {}   {}",
                        if yes(&c["checked"]) {
                            "✓"
                        } else if !s(&c["body"]).trim().is_empty() {
                            "●"
                        } else {
                            "○"
                        },
                        n,
                        s(&c["title"])
                    ),
                ));
            }
        }
        rows
    }
    fn show(&mut self, u: &mut Ui) {
        if !matches!(self.overlay, "ai" | "preview" | "batchlist") {
            self.root["tmp"]["assistant"] = V::Null;
        }
        if self.overlay != "preview" {
            self.root["tmp"]["preview"] = V::Null;
        }
        if self.overlay != "prefs" {
            self.root["tmp"]["prefs"] = V::Null;
            self.root["keys"] = V::Null;
        }
        if self.page == "shelf" || self.page == "trash" {
            let indices = self.book_indices();
            if !indices.contains(&self.bi) {
                self.bi = indices.first().copied().unwrap_or(0)
            }
        }
        if self.page == "book" && self.stage > flow(self.b()).0 {
            self.stage = flow(self.b()).0
        }
        u.begin();
        self.render(u);
        u.end()
    }
    fn action(&mut self, u: &Ui, cmd: &str, index: usize) -> Res<()> {
        let h = u.hwnd;
        let parts = cmd.split('|').collect::<Vec<_>>();
        let arg = parts.get(1).copied().unwrap_or("");
        let n = arg.parse::<usize>().unwrap_or(0);
        let bp = self.bp();
        let vp = self.vp();
        let cp = self.cp();
        match parts[0] {
            "home" => {
                self.page = match arg {
                    "trash" => "trash",
                    "stats" => "stats",
                    "notes" => "notes",
                    _ => "shelf",
                };
                self.overlay = "";
                self.put("/tmp/query", json!(""));
                self.focus = false;
            }
            "shelf" => {
                if let Some(i) = self.book_indices().get(index) {
                    self.bi = *i
                }
            }
            "open" => {
                if self.page == "shelf" && !self.book_indices().is_empty() {
                    self.enter()
                }
            }
            "editblurb" => {
                self.enter();
                self.stage = 0;
                self.section = 0;
            }
            "search" => {}
            "new" => {
                self.overlay = "new";
                self.root["tmp"]["new"] = book("", "");
            }
            "create" => {
                let mut b = self.root["tmp"]["new"].clone();
                if s(&b["title"]).trim().is_empty() {
                    return Err("请先填写书名".into());
                }
                b["title"] = json!(s(&b["title"]).trim());
                vec_mut(&mut self.root["lib"]["books"]).insert(0, b);
                self.bi = 0;
                self.enter();
            }
            "dismiss" => {
                self.job = None;
                self.overlay = "";
                self.focus = false
            }
            "aiback" => self.overlay = "ai",
            "trash" => {
                if confirm(h, "将这本书移入回收站？") {
                    self.put(&format!("{bp}/trash"), json!(true));
                }
            }
            "restore" => self.put(&format!("{bp}/trash"), json!(false)),
            "delete" => {
                if confirm(h, "确定永久删除这部作品及其所有章节？建议先导出备份。")
                {
                    let id = s(&self.b()["id"]).to_owned();
                    vec_mut(&mut self.root["lib"]["books"]).remove(self.bi);
                    if let Some(m) = self.root["lib"]["ai"]["books"].as_object_mut() {
                        m.remove(&id);
                    }
                    self.bi = 0;
                    self.dirty = true
                }
            }
            "export" | "backup" => {
                let (ext, raw) = if cmd == "export" {
                    ("txt", manuscript(self.b()).replace('\n', "\r\n"))
                } else {
                    (
                        "json",
                        serde_json::to_string_pretty(
                            &json!({"format":"xincheng-2","book":self.b()}),
                        )
                        .unwrap(),
                    )
                };
                if let Some(path) = file(h, true, &format!("{}.{ext}", s(&self.b()["title"])), ext)
                {
                    fs::write(path, raw).map_err(|e| e.to_string())?
                }
            }
            "import" => {
                if let Some(path) = file(h, false, "", "json") {
                    let b = import(&fs::read_to_string(path).map_err(|e| e.to_string())?)?;
                    vec_mut(&mut self.root["lib"]["books"]).insert(0, b);
                    self.bi = 0;
                    self.dirty = true;
                    self.put("/tmp/query", json!(""));
                }
            }
            "note" => self.ni = index,
            "addnote" => {
                self.ni = 0;
                vec_mut(&mut self.root["lib"]["notes"])
                    .insert(0, json!({"id":uid(),"title":"新灵感","body":""}));
                self.dirty = true;
            }
            "delnote" => {
                if confirm(h, "删除这条笔记？") {
                    vec_mut(&mut self.root["lib"]["notes"]).remove(self.ni);
                    self.ni = 0;
                    self.dirty = true;
                }
            }
            "stage" => {
                let (limit, hint) = flow(self.b());
                if n > limit {
                    return Err(hint);
                }
                self.stage = n;
                self.section = 0;
                self.focus = false;
                if n == 2 && self.v().is_null() {
                    self.vi = 0;
                    self.ci = 0
                }
                self.remember();
            }
            "section" => self.section = index,
            "cast" => self.ri = index,
            "volume" => {
                self.vi = index;
                self.ci = 0;
                self.remember();
            }
            "chapter" => {
                let rows = self.chapter_rows();
                if let Some((v, c, _)) = rows.get(index) {
                    self.vi = *v;
                    self.ci = *c;
                    self.remember();
                }
            }
            "prev" | "next" => {
                let n = first(self.b(), self.vi) + self.ci;
                let goal = if cmd == "prev" { n - 1 } else { n + 1 };
                let chosen = arr(&self.b()["volumes"])
                    .iter()
                    .enumerate()
                    .find_map(|(i, v)| {
                        let j = goal.checked_sub(first(self.b(), i))?;
                        (j < arr(&v["chapters"]).len()).then_some((i, j))
                    });
                if let Some((i, j)) = chosen {
                    self.vi = i;
                    self.ci = j;
                    self.remember()
                }
            }
            "add" | "up" | "down" | "remove" => {
                let (path, mut idx) = match arg {
                    "cast" => (format!("{bp}/cast"), self.ri),
                    "volume" => (format!("{bp}/volumes"), self.vi),
                    _ => (format!("{vp}/chapters"), self.ci),
                };
                let list = vec_mut(self.at(&path));
                match parts[0] {
                    "add" => {
                        idx = list.len();
                        list.push(match arg {
                            "cast" => json!({"id":uid(),"title":"","summary":""}),
                            "volume" => json!({"id":uid(),"title":"","summary":"","chapters":[]}),
                            _ => chapter(),
                        });
                    }
                    "remove" => {
                        if idx >= list.len() || !confirm(h, "确定删除当前条目和其中的全部内容？")
                        {
                            return Ok(());
                        }
                        list.remove(idx);
                        idx = idx.min(list.len().saturating_sub(1));
                    }
                    "up" => {
                        if idx > 0 && idx < list.len() {
                            list.swap(idx, idx - 1);
                            idx -= 1
                        }
                    }
                    _ => {
                        if idx + 1 < list.len() {
                            list.swap(idx, idx + 1);
                            idx += 1
                        }
                    }
                }
                match arg {
                    "cast" => self.ri = idx,
                    "volume" => {
                        self.vi = idx;
                        self.ci = 0
                    }
                    _ => self.ci = idx,
                }
                self.touch(true);
                self.remember()
            }
            "cover" => {
                let p = if self.overlay == "new" {
                    "/tmp/new"
                } else {
                    &bp
                };
                let val = num(&self.value(p)["cover"]);
                self.put(&format!("{p}/cover"), json!((val + 1) % 6));
            }
            "genres" => {
                self.back = self.overlay;
                self.overlay = "genres";
                self.group = 0;
                self.tag = 0;
                self.root["tmp"]["filter"] = json!("");
                let p = if self.back == "new" { "/tmp/new" } else { &bp };
                self.root["tmp"]["genre"] = self.value(&format!("{p}/genre")).clone();
                self.root["tmp"]["tags"] = self.value(&format!("{p}/tags")).clone();
                if !self.root["tmp"]["tags"].is_object() {
                    self.root["tmp"]["tags"] = json!({})
                }
            }
            "taggroup" => {
                self.group = n;
                self.tag = 0;
                self.root["tmp"]["filter"] = json!("");
            }
            "tag" => {
                self.tag = index;
                if let Some(tag) = self.filtered_tags().get(index) {
                    self.toggle_tag(tag)
                }
            }
            "tagfilter" => {
                self.tag = 0;
            }
            "custom" => {
                let t = s(self.value("/tmp/filter")).trim().to_owned();
                if t.is_empty() || t.encode_utf16().count() > if self.group == 0 { 16 } else { 32 }
                {
                    return Err("请输入合适长度的标签或主分类。".into());
                }
                self.toggle_tag(&t);
                self.root["tmp"]["filter"] = json!("")
            }
            "tagapply" | "tagcancel" => {
                if cmd == "tagapply" {
                    let p = if self.back == "new" { "/tmp/new" } else { &bp };
                    for k in ["genre", "tags"] {
                        self.put(&format!("{p}/{k}"), self.root["tmp"][k].clone());
                    }
                    if self.back != "new" {
                        self.touch(true)
                    }
                }
                self.overlay = self.back;
            }
            "togglememo" => self.show_memo = !self.show_memo,
            "focus" => self.focus = !self.focus,
            "pass" => {
                self.put(&format!("{cp}/checked"), json!(!yes(&self.c()["checked"])));
                self.touch(false);
            }
            "savever" => {
                snapshot(self.at(&cp));
                self.history = 0;
                self.dirty = true
            }
            "versions" => {
                self.history = 0;
                self.overlay = "versions";
            }
            "version" => self.history = index,
            "restorever" => {
                if confirm(h, "恢复此版本？当前非空正文会先保存一份快照。") {
                    let val = self.c()["versions"][self.history]["body"].clone();
                    snapshot(self.at(&cp));
                    self.edit(&format!("{cp}/body"), s(&val).into());
                    self.overlay = "";
                }
            }
            "read" => self.overlay = "read",
            "check" => {
                let checked = !yes(&self.b()["tasks"][n]);
                self.put(&format!("{bp}/tasks/{n}"), json!(checked));
                self.touch(true);
            }
            "finish" => {
                let done = yes(&self.b()["done"]);
                if !done && !(0..4).all(|i| yes(&self.b()["tasks"][i])) {
                    return Err("请先完成全部收尾检查。".into());
                }
                self.put(&format!("{bp}/done"), json!(!done));
                self.touch(false);
            }
            "reference" => self.overlay = "reference",
            "legacy" => self.overlay = "legacy",
            "batchrow" => self.root["tmp"]["assistant"]["selected"] = json!(index),
            "prefs" | "pref" | "scope" | "applyprefs" | "profile" | "newprofile" | "dupprofile"
            | "delprofile" | "provider" | "protocol" | "exact" | "reason" | "setdefault"
            | "skill" | "newskill" | "delskill" | "loadskill" | "bindings" | "routes" | "tpl"
            | "reset" | "models" | "test" | "modelchoice" | "github" => {
                self.setting_action(h, &parts, index)?
            }
            "ai" | "batch" | "send" | "append" | "replace" | "preview" | "usebatch"
            | "cancelai" | "revise" | "canceljob" | "batchlist" | "batchback" | "resume" => {
                self.ai_action(h, &parts)?
            }
            _ => {}
        }
        Ok(())
    }
}
fn main() {
    let win = window();
    if win.is_null() {
        return;
    }
    let (store, lib) = match Store::open() {
        Ok(x) => x,
        Err(e) => {
            alert(win, &e);
            return;
        }
    };
    let mut app = App::new(store, lib);
    let mut ui = Ui::new(win);
    app.show(&mut ui);
    unsafe {
        ShowWindow(win, SW_SHOW);
        SetTimer(win, 3, 150, None);
        let mut m = MSG::default();
        while GetMessageW(&mut m, null_mut(), 0, 0) > 0 {
            match m.message {
                EXIT => {
                    app.sync(&mut ui);
                    if app.flush() || confirm(win, "书稿无法保存，确定放弃最后的修改并退出吗？")
                    {
                        DestroyWindow(win);
                    } else {
                        alert(win, &app.status)
                    }
                }
                LAYOUT => {
                    app.sync(&mut ui);
                    app.show(&mut ui)
                }
                EDITED => {
                    SetTimer(win, 1, 350, None);
                }
                WM_TIMER if m.hwnd == win && m.wParam == 1 => {
                    KillTimer(win, 1);
                    app.sync(&mut ui);
                    if !app.flush() {
                        alert(win, &app.status)
                    }
                    if app.page == "book" && app.overlay.is_empty() {
                        let (limit, hint) = flow(app.b());
                        ui.refresh_status(
                            &app.status,
                            app.stage,
                            limit,
                            &hint,
                            count(&app.c()["body"]),
                            yes(&app.c()["checked"]),
                        );
                    }
                    if app.overlay == "ai" && app.job.is_none() {
                        ui.enable_results(!s(app.value("/tmp/assistant/output")).trim().is_empty())
                    }
                }
                WM_TIMER if m.hwnd == win && m.wParam == 3 => {
                    if app.job.is_some() {
                        app.sync(&mut ui)
                    }
                    if app.poll(win) {
                        app.show(&mut ui)
                    }
                }
                ACTION => {
                    if let Some((cmd, index)) = ui.event(m.wParam, m.lParam) {
                        app.sync(&mut ui);
                        if let Err(e) = app.action(&ui, &cmd, index) {
                            alert(win, &e)
                        }
                        if !app.flush() {
                            alert(win, &app.status)
                        }
                        app.show(&mut ui);
                    }
                }
                WM_KEYDOWN
                    if m.wParam == 65 && GetKeyState(VK_CONTROL as i32) < 0 && ui.select_all() => {}
                WM_KEYDOWN if m.wParam == 83 && GetKeyState(VK_CONTROL as i32) < 0 => {
                    app.sync(&mut ui);
                    if !app.flush() {
                        alert(win, &app.status)
                    }
                }
                _ => {
                    if m.message == WM_KEYDOWN && m.wParam == 9 && IsDialogMessageW(win, &m) != 0 {
                        continue;
                    }
                    TranslateMessage(&m);
                    DispatchMessageW(&m);
                }
            }
        }
    }
}
