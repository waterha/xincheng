use super::*;

const COVERS: [u32; 6] = [0x52867a, 0x3c5c79, 0x974b56, 0x256356, 0x765280, 0x946336];
pub fn rows(items: &V, key: &str) -> Vec<String> {
    arr(items)
        .iter()
        .enumerate()
        .map(|(i, v)| {
            format!(
                "  {}    {}",
                i + 1,
                if s(&v[key]).is_empty() {
                    "未命名"
                } else {
                    s(&v[key])
                }
            )
        })
        .collect()
}
pub fn flag(cond: bool) -> i32 {
    if cond {
        2
    } else {
        0
    }
}
impl App {
    pub fn field(
        &self,
        u: &mut Ui,
        path: &str,
        title: &str,
        task: &str,
        x: i32,
        y: i32,
        w: i32,
        h: i32,
    ) {
        u.txt(title, x, y, w - 90, -14, INK);
        if !task.is_empty() {
            u.btn(
                &format!("ai|{task}|{path}|{title}"),
                "✦  AI 辅助",
                x + w - 86,
                y - 3,
                86,
                2,
            )
        }
        u.edit(path, &text(self.value(path)), x, y + 38, w, h, 15)
    }
    pub fn basic(&self, u: &mut Ui, path: &str, x: i32, y: i32, w: i32, h: i32) {
        self.field(
            u,
            &format!("{path}/title"),
            "书名",
            "name",
            x,
            y,
            w - 174,
            34,
        );
        let i = num(&self.value(path)["cover"]) % 6;
        u.btn(
            "cover",
            &format!(
                "封面色 · {}",
                ["竹青", "藏蓝", "绛红", "松绿", "藤紫", "琥珀"][i]
            ),
            x + w - 158,
            y + 38,
            158,
            2,
        );
        u.box_(x + w - 158, y + 76, 158, 3, COVERS[i]);
        self.field(
            u,
            &format!("{path}/genre"),
            "本书类型",
            "name",
            x,
            y + 92,
            w - 174,
            34,
        );
        u.btn("genres", "选择分类与标签", x + w - 158, y + 130, 158, 2);
        let tags = &self.value(path)["tags"];
        for (i, (k, label)) in [("themes", "主题"), ("roles", "角色"), ("plots", "情节")]
            .iter()
            .enumerate()
        {
            let val = text(&tags[*k]);
            u.txt(
                &format!(
                    "{label}    {}",
                    if val.is_empty() { "未选择" } else { &val }
                ),
                x,
                y + 179 + i as i32 * 27,
                w,
                14,
                MUTE,
            )
        }
        if path != "/tmp/new" {
            self.field(
                u,
                &format!("{path}/blurb"),
                "作品简介     ·     选填，AI 不读取已有简介",
                "blurb",
                x,
                y + 261,
                w,
                (h - 300).max(55),
            );
        }
    }
    pub fn filtered_tags(&self) -> Vec<String> {
        let key = s(&self.cat["groups"][self.group]["id"]);
        let q = s(self.value("/tmp/filter")).trim().to_lowercase();
        let mut choices = arr(&self.cat["options"][key])
            .iter()
            .map(|v| s(v).to_string())
            .collect::<Vec<_>>();
        for t in arr(&self.root["tmp"]["tags"][key]) {
            if !choices.iter().any(|x| x == s(t)) {
                choices.push(s(t).to_string())
            }
        }
        choices.retain(|x| x.to_lowercase().contains(&q));
        choices
    }
    pub fn toggle_tag(&mut self, t: &str) {
        let key = s(&self.cat["groups"][self.group]["id"]);
        if self.group == 0 {
            self.root["tmp"]["genre"] = json!(t)
        } else {
            let tags = vec_mut(&mut self.root["tmp"]["tags"][key]);
            if let Some(i) = tags.iter().position(|x| s(x) == t) {
                tags.remove(i);
            } else {
                tags.push(json!(t))
            }
        }
    }
    pub fn render(&self, u: &mut Ui) {
        let (w, h) = (u.w, u.h);
        u.box_(0, 0, w, 72, WHITE);
        u.box_(0, 72, w, 1, EDGE);
        u.txt("星程写作", 28, 16, 152, -24, GREEN);
        u.txt("原生版", 145, 22, 80, 13, MUTE);
        u.box_(0, h - 34, w, 34, WHITE);
        let status = if self.job.is_some() {
            "正在请求模型…"
        } else {
            &self.status
        };
        u.txt(status, 22, h - 30, 320, 13, GREEN);
        u.txt(
            "Ctrl + S 保存     ·     本地书库",
            w - 240,
            h - 30,
            230,
            13,
            MUTE,
        );
        match self.overlay {
            "prefs" => return self.settings(u),
            "ai" | "preview" | "batchlist" => return self.assistant(u),
            "new" => {
                let width = 670;
                let x = (w - width) / 2;
                u.box_(x, 96, width, h - 156, WHITE);
                u.txt("新建书籍", x + 36, 116, 420, -23, INK);
                self.basic(u, "/tmp/new", x + 36, 176, width - 72, 300);
                u.btn("dismiss", "取消", x + width - 320, h - 127, 90, 0);
                u.btn("create", "创建并进入设定", x + width - 212, h - 127, 175, 1);
                return;
            }
            "genres" => {
                u.txt(
                    "作品类型     /     主分类单选，其他可多选",
                    222,
                    20,
                    w - 510,
                    -16,
                    INK,
                );
                u.btn("tagcancel", "取消", w - 228, 18, 88, 0);
                u.btn("tagapply", "确认选择", w - 128, 18, 104, 1);
                let width = (w - 80) / 2;
                u.box_(22, 92, w - 44, h - 147, WHITE);
                for (i, g) in arr(&self.cat["groups"]).iter().enumerate() {
                    u.btn(
                        &format!("taggroup|{i}"),
                        s(&g["name"]),
                        42 + i as i32 * 110,
                        112,
                        100,
                        flag(self.group == i),
                    )
                }
                u.edit(
                    "/tmp/filter",
                    s(self.value("/tmp/filter")),
                    42,
                    166,
                    width - 205,
                    34,
                    15,
                );
                u.btn("tagfilter", "搜索", width - 154, 166, 76, 0);
                u.btn("custom", "添加自定义", width - 70, 166, 104, 2);
                let k = s(&self.cat["groups"][self.group]["id"]);
                let t = &self.root["tmp"];
                let choices = self.filtered_tags();
                let labels = choices
                    .iter()
                    .map(|x| {
                        format!(
                            "    {}    {x}",
                            if s(&t["genre"]) == x && self.group == 0
                                || arr(&t["tags"][k]).iter().any(|a| s(a) == x)
                            {
                                "✓"
                            } else {
                                "·"
                            }
                        )
                    })
                    .collect::<Vec<_>>();
                u.select("tag", &labels, self.tag, 42, 219, width - 8, h - 297);
                u.txt("已选分类与标签", width + 65, 166, 340, -18, INK);
                let mut lines = vec![format!("主分类     {}", s(&t["genre"]))];
                for g in arr(&self.cat["groups"]).iter().skip(1) {
                    lines.push(format!(
                        "{}\n{}",
                        s(&g["name"]),
                        text(&t["tags"][s(&g["id"])])
                    ))
                }
                u.edit(
                    "!tags",
                    &lines.join("\n\n"),
                    width + 65,
                    219,
                    width - 28,
                    h - 297,
                    16,
                );
                return;
            }
            "versions" | "read" | "reference" | "legacy" => {
                let isver = self.overlay == "versions";
                u.txt(
                    if isver {
                        "正文版本"
                    } else if self.overlay == "read" {
                        "全文通读"
                    } else if self.overlay == "legacy" {
                        "旧版规划笔记"
                    } else {
                        "写作参考"
                    },
                    221,
                    19,
                    w - 500,
                    -20,
                    INK,
                );
                u.btn("dismiss", "返回编辑", w - 144, 18, 116, 2);
                let mut y = 99;
                let raw = if isver {
                    let vs = arr(&self.c()["versions"]);
                    let labels = vs
                        .iter()
                        .enumerate()
                        .map(|(i, v)| {
                            format!(
                                "版本 {}     {} 字     {}",
                                i + 1,
                                count(&v["body"]),
                                s(&v["body"]).chars().take(25).collect::<String>()
                            )
                        })
                        .collect::<Vec<_>>();
                    u.select("version", &labels, self.history, 40, y, w - 242, 34);
                    u.btn(
                        "restorever",
                        "恢复所选版本",
                        w - 184,
                        y,
                        144,
                        if vs.is_empty() { 4 } else { 1 },
                    );
                    y += 52;
                    s(&self.c()["versions"][self.history]["body"]).to_string()
                } else if self.overlay == "read" {
                    manuscript(self.b())
                } else if self.overlay == "legacy" {
                    s(&self.v()["legacyNotes"]).to_owned()
                } else {
                    self.reference()
                };
                u.edit("!read", &raw, 38, y, w - 76, h - y - 60, 18);
                return;
            }
            _ => {}
        }
        if self.page == "book" {
            return self.studio(u);
        }
        for (i, (cmd, title)) in [
            ("shelf", "我的书架"),
            ("notes", "灵感笔记"),
            ("stats", "写作统计"),
            ("trash", "回收站"),
        ]
        .iter()
        .enumerate()
        {
            u.btn(
                &format!("home|{cmd}"),
                title,
                224 + i as i32 * 110,
                18,
                100,
                flag(*cmd == self.page),
            );
        }
        u.btn("prefs", "偏好设置", w - 140, 18, 114, 0);
        let x = 32;
        let y = 102;
        if self.page == "stats" {
            u.txt("写作统计", x, y, 400, -24, INK);
            let books = arr(&self.lib()["books"])
                .iter()
                .filter(|b| !yes(&b["trash"]))
                .collect::<Vec<_>>();
            let cards = [
                ("作品总数", books.len()),
                ("正文总字数", books.iter().map(|b| words(b)).sum()),
                ("今日新增", num(&self.lib()["log"][today()])),
                ("每日目标", num(&self.lib()["goal"])),
            ];
            let cw = (w - 64) / 4;
            for (i, (title, n)) in cards.iter().enumerate() {
                let left = x + i as i32 * cw;
                u.box_(left, 161, cw - 14, 128, WHITE);
                u.txt(title, left + 20, 179, cw - 32, 15, MUTE);
                u.txt(&n.to_string(), left + 20, 211, cw - 32, -30, GREEN)
            }
            u.txt("每日新增字数", x, 315, 260, -18, INK);
            let mut data = vec![];
            if let Some(log) = self.lib()["log"].as_object() {
                for (d, v) in log.iter().rev() {
                    data.push(format!("   {d}          {} 字", num(v)))
                }
            }
            u.select("static", &data, usize::MAX, x, 361, w - 64, h - 421);
            return;
        }
        let left = (w / 3).clamp(285, 410);
        let right = left + 68;
        let rw = w - right - 52;
        if self.page == "notes" {
            u.txt("灵感笔记", x, y, 172, -22, INK);
            u.btn("addnote", "＋ 新笔记", left - 80, y, 111, 1);
            let notes = &self.lib()["notes"];
            u.select(
                "note",
                &rows(notes, "title"),
                self.ni,
                x,
                163,
                left,
                h - 219,
            );
            if !notes[self.ni].is_null() {
                let p = format!("/lib/notes/{}", self.ni);
                self.field(u, &format!("{p}/title"), "标题", "name", right, 107, rw, 34);
                self.field(
                    u,
                    &format!("{p}/body"),
                    "灵感内容",
                    "note",
                    right,
                    200,
                    rw,
                    h - 350,
                );
                u.btn("delnote", "删除笔记", right, h - 94, 108, 3);
            }
            return;
        }
        let trash = self.page == "trash";
        u.txt(
            if trash { "回收站" } else { "我的书架" },
            x,
            y,
            200,
            -24,
            INK,
        );
        if !trash {
            u.btn("import", "导入备份", w - 304, y, 119, 0);
            u.btn("new", "＋ 新建书籍", w - 169, y, 138, 1)
        }
        let ix = self.book_indices();
        u.edit(
            "/tmp/query",
            s(self.value("/tmp/query")),
            x,
            165,
            left - 90,
            34,
            15,
        );
        u.btn("search", "搜索", x + left - 80, 165, 80, 2);
        let labels = ix
            .iter()
            .map(|i| {
                let b = &self.lib()["books"][*i];
                format!(
                    "   {}   {}",
                    if yes(&b["done"]) {
                        "完结"
                    } else {
                        s(&self.cat["steps"][num(&b["step"])])
                    },
                    s(&b["title"])
                )
            })
            .collect::<Vec<_>>();
        u.select(
            "shelf",
            &labels,
            ix.iter().position(|i| *i == self.bi).unwrap_or(0),
            x,
            215,
            left,
            h - 270,
        );
        let right = right + 12;
        let rw = rw - 24;
        u.box_(right - 25, 165, rw + 50, h - 220, WHITE);
        if ix.is_empty() {
            u.txt("暂无作品", right, 210, rw, -22, MUTE);
            return;
        }
        let b = self.b();
        u.box_(right - 25, 165, rw + 50, 150, 0xe4f1e9);
        u.box_(right - 25, 165, 5, 150, GREEN);
        let tint = COVERS[num(&b["cover"]) % 6];
        u.box_(right, 183, 81, 114, tint);
        u.box_(right + 5, 183, 1, 114, 0xd5d6bc);
        for (i, ch) in s(&b["title"]).chars().take(5).enumerate() {
            u.txt(
                &ch.to_string(),
                right + 35,
                186 + i as i32 * 20,
                34,
                -15,
                WHITE,
            )
        }
        u.txt(
            &format!(
                "{}     /     {} 卷     /     {} 章     /     {} 字",
                s(&b["genre"]),
                arr(&b["volumes"]).len(),
                chapters(b).count(),
                words(b)
            ),
            right + 107,
            188,
            rw - 113,
            15,
            GREEN,
        );
        u.txt(s(&b["title"]), right + 106, 229, rw - 112, -30, INK);
        u.txt("作品简介", right, 333, rw, -15, INK);
        u.edit(
            "!summary",
            if s(&b["blurb"]).is_empty() {
                "还没有简介，可以在设定中添加。"
            } else {
                s(&b["blurb"])
            },
            right,
            372,
            rw,
            h - 515,
            15,
        );
        u.btn("backup", "导出备份", right, h - 114, 96, 0);
        u.btn("export", "导出正文", right + 105, h - 114, 96, 0);
        u.btn(
            if trash { "delete" } else { "trash" },
            if trash {
                "永久删除"
            } else {
                "移入回收站"
            },
            right + 210,
            h - 114,
            105,
            3,
        );
        u.btn(
            if trash { "restore" } else { "open" },
            if trash {
                "恢复作品"
            } else if yes(&b["done"]) {
                "查看作品"
            } else {
                "继续写作  →"
            },
            right + rw - 128,
            h - 114,
            128,
            1,
        );
    }
    fn studio(&self, u: &mut Ui) {
        let (w, h) = (u.w, u.h);
        let b = self.b();
        let bp = self.bp();
        let vp = self.vp();
        let cp = self.cp();
        let (limit, hint) = flow(b);
        u.btn("home|shelf", "← 书架", 215, 18, 88, 0);
        u.txt(s(&b["title"]), 322, 17, w - 712, -21, INK);
        u.btn("backup", "导出备份", w - 365, 18, 100, 0);
        u.btn("export", "导出正文", w - 256, 18, 100, 0);
        u.btn("prefs", "偏好设置", w - 147, 18, 119, 0);
        if self.focus && self.stage == 3 {
            u.btn("focus", "退出专注", w - 158, 90, 130, 2);
            u.txt(s(&self.c()["title"]), 44, 86, w - 260, -22, INK);
            u.edit(
                &format!("{cp}/body"),
                s(&self.c()["body"]),
                55,
                148,
                w - 110,
                h - 209,
                num(&self.lib()["size"]).clamp(14, 28) as i32,
            );
            return;
        }
        let sw = (w - 56) / 5;
        for (i, t) in arr(&self.cat["steps"]).iter().enumerate() {
            u.btn(
                &format!("stage|{i}"),
                &format!("0{}     {}", i + 1, s(t)),
                28 + i as i32 * sw,
                92,
                sw - 9,
                if i == self.stage {
                    1
                } else if i > limit {
                    4
                } else {
                    0
                },
            )
        }
        let y = 156;
        let x = 28;
        let left = (w / 4).clamp(240, 340);
        let right = x + left + 38;
        let rw = w - right - 51;
        let bottom = h - 110;
        u.box_(right - 20, 146, rw + 40, bottom - 133, WHITE);
        u.txt(&hint, 28, h - 79, w - 312, 14, MUTE);
        if self.stage < 4 {
            u.btn(
                &format!("stage|{}", self.stage + 1),
                "下一步   →",
                w - 181,
                h - 82,
                146,
                if self.stage < limit { 1 } else { 4 },
            )
        }
        match self.stage {
            0 => {
                u.txt("作品设定", x, y, left, -18, INK);
                u.select(
                    "section",
                    &[
                        "   基本信息".into(),
                        "   写作要求与世界观".into(),
                        "   角色档案".into(),
                    ],
                    self.section,
                    x,
                    202,
                    left,
                    106,
                );
                if self.section == 0 {
                    self.basic(u, &bp, right, 168, rw, bottom - 168)
                }
                if self.section == 1 {
                    let row = (bottom - 166) / 3;
                    for (i, (k, label, task)) in [
                        ("rules", "全局写作要求", "setting"),
                        ("world", "世界观", "world"),
                        ("background", "故事背景", "setting"),
                    ]
                    .iter()
                    .enumerate()
                    {
                        self.field(
                            u,
                            &format!("{bp}/{k}"),
                            label,
                            task,
                            right,
                            166 + i as i32 * row,
                            rw,
                            row - 54,
                        )
                    }
                }
                if self.section == 2 {
                    let cast = &b["cast"];
                    u.btn("add|cast", "＋ 添加角色", x, 326, left, 2);
                    u.select(
                        "cast",
                        &rows(cast, "title"),
                        self.ri,
                        x,
                        373,
                        left,
                        bottom - 371,
                    );
                    if !cast[self.ri].is_null() {
                        let rp = self.rp();
                        self.field(
                            u,
                            &format!("{rp}/title"),
                            "角色姓名",
                            "name",
                            right,
                            168,
                            rw,
                            34,
                        );
                        self.field(
                            u,
                            &format!("{rp}/summary"),
                            "角色小传",
                            "character",
                            right,
                            262,
                            rw,
                            bottom - 366,
                        );
                        self.order(u, "cast", right, bottom - 42);
                    } else {
                        u.txt("先添加一名角色", right, 174, rw, -17, MUTE)
                    }
                }
            }
            1 => {
                u.txt("分卷大纲", x, y, left, -18, INK);
                u.btn("add|volume", "＋ 新建分卷", x, 205, left, 2);
                u.select(
                    "volume",
                    &rows(&b["volumes"], "title"),
                    self.vi,
                    x,
                    254,
                    left,
                    bottom - 252,
                );
                if self.v().is_null() {
                    u.txt(
                        "创建第一卷，安排故事的主要转折。",
                        right,
                        169,
                        rw,
                        -17,
                        MUTE,
                    );
                    return;
                }
                self.field(
                    u,
                    &format!("{vp}/title"),
                    "卷名",
                    "name",
                    right,
                    168,
                    rw,
                    34,
                );
                self.field(
                    u,
                    &format!("{vp}/summary"),
                    "本卷走向",
                    "volume",
                    right,
                    262,
                    rw,
                    bottom - 366,
                );
                self.order(u, "volume", right, bottom - 42);
                if !s(&self.v()["legacyNotes"]).is_empty() {
                    u.btn(
                        "legacy",
                        "旧版规划笔记",
                        right + rw - 142,
                        bottom - 42,
                        142,
                        2,
                    )
                }
            }
            2 | 3 => {
                let list = self.chapter_rows();
                let sel = list
                    .iter()
                    .rposition(|(i, j, _)| *i == self.vi && *j == self.ci)
                    .unwrap_or(0);
                u.txt("章节目录", x, y, left, -18, INK);
                u.select(
                    "chapter",
                    &list.into_iter().map(|(_, _, t)| t).collect::<Vec<_>>(),
                    sel,
                    x,
                    203,
                    left,
                    bottom - 201,
                );
                let c = self.c();
                if self.stage == 2 {
                    u.txt(
                        &format!("第 {} 卷  {}", self.vi + 1, s(&self.v()["title"])),
                        right,
                        166,
                        rw - 270,
                        -17,
                        INK,
                    );
                    u.btn("add|chapter", "＋ 新建章节", right + rw - 258, 164, 115, 2);
                    u.btn("batch", "✦ AI 生成大纲", right + rw - 134, 164, 134, 1);
                    let compact = (695 - h).clamp(0, 48);
                    u.edit(
                        "!volume",
                        s(&self.v()["summary"]),
                        right,
                        211,
                        rw,
                        62 - compact / 3,
                        14,
                    );
                    if c.is_null() {
                        u.txt("本卷尚未规划章节", right, 310, rw, -17, MUTE);
                        return;
                    }
                    self.field(
                        u,
                        &format!("{cp}/title"),
                        &format!("第 {} 章 · 章节名", first(b, self.vi) + self.ci),
                        "name",
                        right,
                        287 - compact / 2,
                        rw,
                        34,
                    );
                    self.field(
                        u,
                        &format!("{cp}/summary"),
                        "章节大纲",
                        "blueprint",
                        right,
                        379 - compact * 3 / 4,
                        rw,
                        (bottom - 480 + compact * 3 / 4).max(48),
                    );
                    self.order(u, "chapter", right, bottom - 41);
                } else {
                    u.txt(
                        &format!(
                            "第 {} 章    {}",
                            first(b, self.vi) + self.ci,
                            s(&c["title"])
                        ),
                        right,
                        163,
                        rw - 209,
                        -18,
                        INK,
                    );
                    u.btn("reference", "写作参考", right + rw - 202, 160, 99, 2);
                    u.btn("focus", "专注写作", right + rw - 94, 160, 94, 0);
                    let bw = (rw - 40) / 6;
                    for (i, (key, title)) in [
                        ("draft", "AI 写稿"),
                        ("review", "审稿"),
                        ("revise", "修稿"),
                        ("memo", "纪要"),
                        ("savever", "保存版本"),
                        ("versions", "历史版本"),
                    ]
                    .iter()
                    .enumerate()
                    {
                        let cmd = if i < 4 {
                            format!(
                                "ai|{key}|{cp}/{}|{title}",
                                if i == 3 { "memo" } else { "body" }
                            )
                        } else {
                            key.to_string()
                        };
                        u.btn(
                            &cmd,
                            title,
                            right + i as i32 * (bw + 8),
                            205,
                            bw,
                            if i == 0 { 1 } else { 0 },
                        )
                    }
                    u.edit(
                        &format!("{cp}/body"),
                        s(&c["body"]),
                        right,
                        250,
                        rw,
                        bottom - 397,
                        num(&self.lib()["size"]).clamp(14, 28) as i32,
                    );
                    u.txt("章节纪要", right, bottom - 139, rw / 2, 13, MUTE);
                    u.edit(
                        &format!("{cp}/memo"),
                        s(&c["memo"]),
                        right,
                        bottom - 111,
                        rw,
                        55,
                        14,
                    );
                    u.btn("prev", "上一章", right, bottom - 43, 87, 0);
                    u.btn("next", "下一章", right + 94, bottom - 43, 87, 0);
                    u.txt(
                        &format!("本章 {} 字", count(&c["body"])),
                        right + 201,
                        bottom - 41,
                        rw - 348,
                        14,
                        MUTE,
                    );
                    u.btn(
                        "pass",
                        if yes(&c["checked"]) {
                            "✓ 已校对"
                        } else {
                            "标记校对"
                        },
                        right + rw - 124,
                        bottom - 43,
                        124,
                        flag(yes(&c["checked"])),
                    );
                }
            }
            _ => {
                u.txt("完结检查", x, y, left, -18, INK);
                for (i, k) in arr(&self.cat["checks"]).iter().enumerate() {
                    let checked = yes(&b["tasks"][i]);
                    u.btn(
                        &format!("check|{i}"),
                        &format!("{}   {}", if checked { "✓" } else { "○" }, s(k)),
                        x,
                        206 + i as i32 * 47,
                        left,
                        flag(checked),
                    )
                }
                u.btn("read", "通读全书", x, 404, left, 2);
                u.btn(
                    "finish",
                    if yes(&b["done"]) {
                        "恢复创作"
                    } else {
                        "标记完结"
                    },
                    x,
                    452,
                    left,
                    1,
                );
                self.field(
                    u,
                    &format!("{bp}/ending"),
                    "收尾笔记",
                    "ending",
                    right,
                    170,
                    rw,
                    bottom - 220,
                );
            }
        }
    }
    fn order(&self, u: &mut Ui, id: &str, x: i32, y: i32) {
        for (i, (cmd, label)) in [("up", "↑ 上移"), ("down", "↓ 下移"), ("remove", "删除")]
            .iter()
            .enumerate()
        {
            u.btn(
                &format!("{cmd}|{id}"),
                label,
                x + i as i32 * 101,
                y,
                92,
                if i == 2 { 3 } else { 0 },
            )
        }
    }
}
