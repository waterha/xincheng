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
                "作品标记 · {}",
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
        u.art(Art::Mark, 26, 16, 39, 39);
        u.txt("星程写作", 73, 18, 122, -22, INK);
        u.box_(193, 23, 1, 26, EDGE);
        u.box_(0, h - 34, w, 34, WHITE);
        let status = if self.job.is_some() {
            "正在请求模型…"
        } else {
            &self.status
        };
        u.pill(24, h - 20, 7, 7, GREEN);
        u.txt(status, 40, h - 30, 320, 13, MUTE);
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
                u.card(x, 96, width, h - 156);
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
                u.card(22, 92, w - 44, h - 147);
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
                let width = (w - 130).min(920);
                u.card((w - width) / 2 - 30, y - 10, width + 60, h - y - 43);
                u.edit("!read", &raw, (w - width) / 2, y + 8, width, h - y - 86, 18);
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
                218 + i as i32 * 119,
                16,
                111,
                if *cmd == self.page { 7 } else { 6 },
            );
        }
        u.btn("prefs", "偏好设置", w - 144, 16, 114, 6);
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
                u.card(left, 161, cw - 14, 128);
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
            u.card(x, 361, w - 64, h - 421);
            if data.is_empty() {
                u.center(
                    "开始写正文后，可以在这里查看每天的新增字数。",
                    x,
                    (h + 270) / 2,
                    w - 64,
                    15,
                    MUTE,
                );
            } else {
                u.select("static", &data, usize::MAX, x + 14, 375, w - 92, h - 449);
            }
            return;
        }
        let left = (w / 3).clamp(285, 410);
        let right = left + 68;
        let rw = w - right - 52;
        if self.page == "notes" {
            u.txt("灵感笔记", x, y, 172, -22, INK);
            u.btn("addnote", "＋ 新笔记", left - 80, y, 111, 1);
            u.card(x - 8, 152, left + 16, h - 195);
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
            if notes[self.ni].is_null() {
                u.card(right - 8, 104, rw + 16, h - 160);
                u.art(Art::Quill, right + rw / 2 - 120, h / 2 - 90, 240, 158);
                u.center("点击「新笔记」记下灵感", right, h / 2 + 80, rw, -16, MUTE);
            } else {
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
        self.bookshelf(u);
    }

    fn bookshelf(&self, u: &mut Ui) {
        let (w, h) = (u.w, u.h);
        let trash = self.page == "trash";
        let ix = self.book_indices();
        let margin = ((w - 1400) / 2).max(if w > 1080 { 40 } else { 24 });
        let span = w - 2 * margin;
        let left = (span * 30 / 100).clamp(284, 394);
        let right = margin + left + 20;
        let rw = w - margin - right;
        let small = h < 710;
        let top = if small { 143 } else { 160 };
        let end = h - 55;
        let pad = if rw < 640 { 21 } else { 31 };
        let inner = right + pad;
        let iw = rw - pad * 2;
        let title_y = if small { 88 } else { 100 };
        u.txt(
            if trash { "回收站" } else { "我的书架" },
            margin,
            title_y,
            156,
            -26,
            INK,
        );
        let badge_x = margin + if trash { 94 } else { 119 };
        u.pill(badge_x, title_y + 8, 57, 24, 0xe4ebe9);
        u.center(
            &format!("{} 部", ix.len()),
            badge_x,
            title_y + 8,
            57,
            12,
            0x506761,
        );
        if !trash {
            u.btn("import", "导入备份", w - margin - 258, title_y + 3, 114, 0);
            u.btn("new", "＋ 新建书籍", w - margin - 130, title_y + 3, 130, 1);
        }
        u.card(margin, top, left, end - top);
        u.edit(
            "/tmp/query",
            s(self.value("/tmp/query")),
            margin + 17,
            top + 17,
            left - 111,
            34,
            14,
        );
        u.btn("search", "搜索", margin + left - 86, top + 17, 70, 2);
        let labels = ix
            .iter()
            .map(|&i| {
                let b = &self.lib()["books"][i];
                let stage = if yes(&b["done"]) {
                    "完结"
                } else {
                    s(&self.cat["steps"][num(&b["step"]).min(flow(b).0)])
                };
                let genre = s(&b["genre"]);
                format!(
                    "book\t{}\t{}\t{}\t{}",
                    num(&b["cover"]),
                    stage,
                    if genre.is_empty() { "未分类" } else { genre },
                    s(&b["title"])
                )
            })
            .collect::<Vec<_>>();
        let base = end - if small { 75 } else { 91 };
        u.select(
            "shelf",
            &labels,
            ix.iter().position(|i| *i == self.bi).unwrap_or(0),
            margin + 10,
            top + 67,
            left - 20,
            base - top - 77,
        );
        let goal = num(&self.lib()["goal"]).max(1);
        let total = num(&self.lib()["log"][today()]);
        u.box_(margin + 18, base, left - 36, 1, EDGE);
        u.icon("\u{e70f}", margin + 21, base + 18, 16, GREEN);
        u.txt("今日写作", margin + 47, base + 13, 85, -14, INK);
        u.center(
            &format!("{total} / {goal} 字"),
            margin + left - 157,
            base + 14,
            142,
            13,
            MUTE,
        );
        let progress = left - 44;
        u.pill(margin + 22, base + 48, progress, 6, 0xe8efec);
        if total > 0 {
            u.pill(
                margin + 22,
                base + 48,
                ((progress as f64 * total.min(goal) as f64 / goal as f64) as i32).max(6),
                6,
                GREEN,
            );
        }
        u.card(right, top, rw, end - top);
        if ix.is_empty() {
            let mid = (top + end) / 2;
            u.art(Art::Quill, right + rw / 2 - 120, mid - 134, 240, 158);
            u.center(
                if !s(self.value("/tmp/query")).is_empty() {
                    "没有匹配的作品，试试其他关键词"
                } else if trash {
                    "回收站是空的"
                } else {
                    "从第一本书开始创作"
                },
                right,
                mid + 36,
                rw,
                -18,
                INK,
            );
            if !trash {
                u.btn("new", "＋ 新建书籍", right + rw / 2 - 68, mid + 91, 136, 1)
            }
            return;
        }
        let b = self.b();
        let done = yes(&b["done"]);
        let (limit, _) = flow(b);
        let phase = num(&b["step"]).min(limit);
        let count_chapters = chapters(b).count();
        let written = chapters(b)
            .filter(|c| !s(&c["body"]).trim().is_empty())
            .count();
        let hero = ((end - top) * 36 / 100).clamp(158, 245);
        let art_w = (hero * 144 / 100).min(iw * 43 / 100);
        let art_h = art_w * 211 / 320;
        u.art(
            Art::Quill,
            right + rw - pad - art_w,
            top + (hero - art_h) / 2,
            art_w,
            art_h,
        );
        let textw = iw - art_w - 6;
        let ty = top + (hero - 133) / 2;
        u.txt(s(&b["title"]), inner, ty, textw, -29, INK);
        u.txt(
            &format!(
                "{}    ·    {} 卷    ·    {} 章    ·    {} 字",
                if s(&b["genre"]).is_empty() {
                    "未分类"
                } else {
                    s(&b["genre"])
                },
                arr(&b["volumes"]).len(),
                count_chapters,
                words(b)
            ),
            inner,
            ty + 47,
            textw,
            14,
            MUTE,
        );
        u.btn(
            if trash { "restore" } else { "open" },
            if trash {
                "恢复作品"
            } else if done {
                "查看作品"
            } else {
                "继续写作  →"
            },
            inner,
            ty + 88,
            144,
            1,
        );
        let y = top + hero;
        u.box_(inner, y, iw, 1, EDGE);
        let dy = if small { 11 } else { 21 };
        u.txt("创作进度", inner, y + dy, 144, -17, INK);
        u.txt(
            &format!("正文已写  {written} / {count_chapters}  章"),
            inner + iw - 151,
            y + dy + 2,
            151,
            13,
            MUTE,
        );
        let sy = y + dy + if small { 36 } else { 46 };
        let spacing = (iw - 75) / 4;
        for (i, name) in arr(&self.cat["steps"]).iter().enumerate() {
            let xx = inner + i as i32 * spacing;
            let passed = done || i < limit;
            let now = !done && i == phase;
            let (fg, bg) = if now {
                (WHITE, GREEN)
            } else if passed {
                (GREEN, PALE)
            } else {
                (MUTE, 0xeff2f2)
            };
            u.pill(xx, sy, 26, 26, bg);
            if passed && !now {
                u.icon("\u{e73e}", xx + 6, sy + 6, 12, fg)
            } else {
                u.center(&(i + 1).to_string(), xx, sy, 26, -13, fg)
            }
            u.txt(
                s(name),
                xx + 34,
                sy,
                41,
                if now { -14 } else { 14 },
                if now {
                    GREEN
                } else if passed {
                    INK
                } else {
                    MUTE
                },
            );
            if i < 4 {
                u.box_(
                    xx + 71,
                    sy + 12,
                    spacing - 82,
                    2,
                    if passed { 0xbcdfd3 } else { EDGE },
                );
            }
        }
        let after = sy + if small { 38 } else { 52 };
        u.box_(inner, after, iw, 1, EDGE);
        let desc = after + dy;
        u.txt("作品简介", inner, desc, 160, -17, INK);
        if !trash {
            u.btn("editblurb", "编辑简介", inner + iw - 99, desc - 3, 99, 9);
        }
        let foot = end - if small { 58 } else { 72 };
        let blurb = s(&b["blurb"]);
        if blurb.trim().is_empty() {
            u.txt("还没有简介", inner, desc + 36, iw, 15, MUTE);
        } else {
            u.edit(
                "!summary",
                blurb,
                inner,
                desc + 32,
                iw,
                (foot - desc - 38).max(44),
                15,
            );
        }
        u.box_(inner, foot, iw, 1, EDGE);
        let by = (foot + end - 34) / 2;
        u.btn("backup", "导出备份", inner, by, 108, 0);
        u.btn("export", "导出正文", inner + 120, by, 108, 0);
        u.btn(
            if trash { "delete" } else { "trash" },
            if trash {
                "永久删除"
            } else {
                "移入回收站"
            },
            inner + iw - 115,
            by,
            115,
            3,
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
            let width = (w - 168).min(925);
            let x = (w - width) / 2;
            u.card(x - 42, 95, width + 84, h - 154);
            u.btn("focus", "退出专注", x + width - 117, 119, 117, 2);
            u.txt(
                &format!(
                    "第 {} 章    {}",
                    first(b, self.vi) + self.ci,
                    s(&self.c()["title"])
                ),
                x,
                116,
                width - 275,
                -23,
                INK,
            );
            u.txt(
                &format!("本章 {} 字", count(&self.c()["body"])),
                x + width - 248,
                123,
                125,
                14,
                MUTE,
            );
            u.box_(x, 173, width, 1, EDGE);
            u.edit(
                &format!("{cp}/body"),
                s(&self.c()["body"]),
                x,
                193,
                width,
                h - 278,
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
        let x = 43;
        let left = (w / 4 - 36).clamp(215, 304);
        let right = x + left + 56;
        let rw = w - right - 51;
        let bottom = h - 110;
        u.card(x - 15, 146, left + 30, bottom - 133);
        u.card(right - 23, 146, rw + 46, bottom - 133);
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
                u.icon("\u{e8fd}", x + 4, y + 11, 17, GREEN);
                u.txt("章节目录", x + 32, y + 3, left - 100, -17, INK);
                u.center(
                    &format!("{} 章", chapters(b).count()),
                    x + left - 62,
                    y + 6,
                    63,
                    13,
                    MUTE,
                );
                u.box_(x, 196, left, 1, EDGE);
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
                        -21,
                        INK,
                    );
                    u.btn("reference", "写作参考", right + rw - 202, 160, 99, 2);
                    u.btn("focus", "专注写作", right + rw - 94, 160, 94, 0);
                    let bw = ((rw - 40) / 6).min(115);
                    u.box_(right, 248, rw, 1, EDGE);
                    for (i, (key, title)) in [
                        ("draft", "AI 写稿"),
                        ("review", "审稿"),
                        ("revise", "修稿"),
                        ("memo", "AI 纪要"),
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
                            if i < 4 {
                                right + i as i32 * (bw + 8)
                            } else {
                                right + rw - (6 - i as i32) * (bw + 8) + 8
                            },
                            205,
                            bw,
                            if i == 0 { 2 } else { 6 },
                        )
                    }
                    let memo_y = bottom - if self.show_memo { 149 } else { 96 };
                    let textwidth = (rw - 22).min(944);
                    u.edit(
                        &format!("{cp}/body"),
                        s(&c["body"]),
                        right + (rw - textwidth) / 2,
                        263,
                        textwidth,
                        memo_y - 276,
                        num(&self.lib()["size"]).clamp(14, 28) as i32,
                    );
                    u.box_(right, memo_y, rw, 1, EDGE);
                    u.btn(
                        "togglememo",
                        if self.show_memo {
                            "收起纪要  ↑"
                        } else {
                            "章节纪要  ↓"
                        },
                        right,
                        memo_y + 4,
                        98,
                        9,
                    );
                    if self.show_memo {
                        u.edit(
                            &format!("{cp}/memo"),
                            s(&c["memo"]),
                            right,
                            memo_y + 41,
                            rw,
                            51,
                            14,
                        );
                    } else {
                        let memo = s(&c["memo"]);
                        u.txt(
                            if memo.is_empty() {
                                "展开后记录本章要点，供下一章参考"
                            } else {
                                memo
                            },
                            right + 111,
                            memo_y + 9,
                            rw - 120,
                            13,
                            MUTE,
                        );
                    }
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
