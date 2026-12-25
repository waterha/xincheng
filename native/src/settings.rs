use super::*;

const AI: &str = "/tmp/prefs/ai";
pub fn bundle(source: &str, mut read: impl FnMut(&str) -> Res<String>) -> Res<String> {
    let mut result = source.trim().to_owned();
    let mut seen = std::collections::HashSet::new();
    if result.is_empty() || result.len() > 65536 || result.contains('\0') {
        return Err("请选择不超过 64 KB 的文本 Skill".into());
    }
    for token in source.split(|c: char| c.is_whitespace() || "()[]`\"'".contains(c)) {
        let path = token.strip_prefix("./").unwrap_or(token);
        if !path.starts_with("references/")
            || !matches!(
                path.rsplit('.')
                    .next()
                    .unwrap_or("")
                    .to_lowercase()
                    .as_str(),
                "txt" | "md" | "markdown"
            )
            || !seen.insert(path)
        {
            continue;
        }
        if seen.len() > 16
            || path.split('/').any(|part| {
                part.is_empty()
                    || part.starts_with('.')
                    || !part
                        .chars()
                        .all(|c| c.is_alphanumeric() || "_-.".contains(c))
            })
        {
            return Err("引用文件路径无效或超过 16 个文件".into());
        }
        let extra = read(path)?;
        result += &format!("\n\n## {path}\n{extra}");
        if result.len() > 65536 || result.contains('\0') {
            return Err("仅支持合计不超过 64 KB 的文本 Skill".into());
        }
    }
    Ok(result)
}
fn local_skill(path: &std::path::Path) -> Res<String> {
    let load = |file: &std::path::Path| -> Res<String> {
        let meta = file.metadata().map_err(|e| e.to_string())?;
        if !meta.is_file() || meta.len() > 65536 {
            return Err("文件过大或无法读取".into());
        }
        fs::read_to_string(file).map_err(|_| "请选择 UTF-8 文本文件".into())
    };
    let base = path
        .parent()
        .ok_or("找不到规则所在目录")?
        .canonicalize()
        .map_err(|e| e.to_string())?;
    bundle(&load(path)?, |name| {
        let target = base
            .join(name)
            .canonicalize()
            .map_err(|_| format!("缺少引用文件 {name}"))?;
        if !target.starts_with(base.join("references")) {
            return Err("引用文件超出规则目录".into());
        }
        load(&target)
    })
}
fn validate_scope(scope: &V, vars: &V) -> Res<()> {
    for item in arr(&scope["skills"]) {
        if s(&item["name"]).trim().is_empty() || s(&item["content"]).trim().is_empty() {
            return Err("请填写自定义 Skill 名称和内容。".into());
        }
    }
    if let Some(ts) = scope["templates"].as_object() {
        for t in ts.values() {
            let role = s(&t["role"]);
            let mut rest = s(&t["guidance"]);
            if role.trim().is_empty() || rest.trim().is_empty() {
                return Err("请填写模板的系统角色和任务指导".into());
            }
            if role.contains(['{', '}']) {
                return Err("系统角色不支持变量，请将变量放在任务指导中".into());
            }
            while let Some((before, after)) = rest.split_once("{{") {
                let (name, tail) = after.split_once("}}").ok_or("请补全模板变量括号")?;
                if before.contains("}}") || vars[name.trim()].is_null() {
                    return Err(format!("请检查模板变量 {name}"));
                }
                rest = tail;
            }
            if rest.contains("}}") {
                return Err("请检查模板变量括号".into());
            }
        }
    }
    Ok(())
}
fn names(items: &V) -> Vec<String> {
    arr(items).iter().map(|x| s(&x["name"]).into()).collect()
}
fn selected(items: &V, id: &str) -> usize {
    arr(items)
        .iter()
        .position(|x| s(&x["id"]) == id)
        .unwrap_or(0)
}
pub fn model_name(p: &V) -> String {
    for k in ["name", "model", "provider"] {
        if !s(&p[k]).is_empty() {
            return s(&p[k]).into();
        }
    }
    "待配置模型".into()
}
impl App {
    pub fn pp(&self) -> String {
        format!("{AI}/profiles/{}", self.profile)
    }
    fn scope(&self) -> String {
        if self.local {
            format!("{AI}/books/{}", s(&self.b()["id"]))
        } else {
            format!("{AI}/global")
        }
    }
    pub fn skills(&self, ai: &V, local: bool) -> Vec<V> {
        let mut items = arr(&self.cat["skills"]).to_vec();
        items.extend_from_slice(arr(&ai["global"]["skills"]));
        if local {
            items.extend_from_slice(arr(&ai["books"][s(&self.b()["id"])]["skills"]))
        }
        items
    }
    pub fn clear_key(&mut self) {
        let id = s(&self.value(&self.pp())["id"]).to_owned();
        self.root["keys"][&id] = json!("");
        self.root["tmp"]["models"] = json!([]);
    }
    fn skill_path(&self) -> String {
        let own = arr(&self.value(&self.scope())["skills"]).len();
        let total = self.skills(self.value(AI), self.local).len();
        if self.skill < total - own {
            return String::new();
        }
        format!("{}/skills/{}", self.scope(), self.skill - (total - own))
    }
    fn binding_options(&self, mode: &str) -> Vec<(String, String)> {
        let ai = self.value(AI);
        let mut opts = vec![(
            "*".to_string(),
            if self.local {
                "跟随全局"
            } else if mode == "routes" {
                "跟随默认模型"
            } else {
                "不使用"
            }
            .to_string(),
        )];
        if mode == "routes" {
            for item in arr(&ai["profiles"]) {
                opts.push((s(&item["id"]).into(), model_name(item)))
            }
        } else {
            if self.local {
                opts.push(("".into(), "本书停用".into()))
            }
            for item in self.skills(ai, self.local) {
                opts.push((s(&item["id"]).into(), s(&item["name"]).into()))
            }
        }
        opts
    }
    pub fn setting_action(&mut self, h: HWND, args: &[&str], i: usize) -> Res<()> {
        let cmd = args[0];
        let arg = args.get(1).copied().unwrap_or("");
        let pp = self.pp();
        let sp = self.scope();
        let p = self.value(&pp);
        let pid = s(&p["id"]).to_owned();
        let profiles = format!("{AI}/profiles");
        let task = s(&self.cat["tasks"][self.task]["id"]).to_owned();

        if self.job.is_some() && cmd != "canceljob" {
            return Err("请等待本次请求完成或取消请求。".into());
        }
        match cmd {
            "prefs" => {
                self.back = self.overlay;
                self.overlay = "prefs";
                self.local = false;
                self.setting = 0;
                self.task = 0;
                self.skill = 0;
                self.profile = 0;
                self.root["tmp"]["prefs"] = json!({"goal":self.lib()["goal"],"size":self.lib()["size"],"ai":self.lib()["ai"]});
                self.root["keys"] = self.root["savedKeys"].clone();
                if !self.root["keys"].is_object() {
                    self.root["keys"] = json!({})
                }
                self.root["tmp"]["models"] = json!([]);
                self.root["tmp"]["result"] = json!("");
            }
            "pref" => {
                self.setting = arg.parse().unwrap_or(0);
                self.root["tmp"]["result"] = json!("")
            }
            "scope" => {
                self.local = !self.local;
                self.skill = 0;
                if self.value(&self.scope()).is_null() {
                    self.put(&self.scope(), empty_scope())
                }
            }
            "applyprefs" => {
                let mut prefs = self.root["tmp"]["prefs"].clone();
                validate_scope(&prefs["ai"]["global"], &self.cat["variables"])?;
                if let Some(books) = prefs["ai"]["books"].as_object() {
                    for book in books.values() {
                        validate_scope(book, &self.cat["variables"])?
                    }
                }
                let goal = num(&prefs["goal"]);
                let size = num(&prefs["size"]);
                if !(1..=999999).contains(&goal) || !(14..=28).contains(&size) {
                    return Err("每日目标范围 1 至 999999，字号范围 14 至 28。".into());
                }
                let ps = vec_mut(&mut prefs["ai"]["profiles"]);
                let n = ps.len();
                for model in ps.iter_mut() {
                    for k in ["model", "name", "endpoint"] {
                        model[k] = json!(s(&model[k]).trim())
                    }
                    if n == 1 && s(&model["model"]).is_empty() && s(&model["endpoint"]).is_empty() {
                        continue;
                    }
                    if s(&model["model"]).is_empty() {
                        return Err("请补全模型名称。".into());
                    }
                    net::address(model, false)?;
                    for k in ["context", "capacity", "maxTokens", "temperature"] {
                        let t = text(&model[k]);
                        if t.trim().is_empty() {
                            model.as_object_mut().unwrap().remove(k);
                            continue;
                        }
                        if k == "temperature" {
                            let temp = t.parse::<f64>().map_err(|_| "温度应为数字")?;
                            if !(0.0..=if s(&model["protocol"]) == "anthropic" {
                                1.0
                            } else {
                                2.0
                            })
                                .contains(&temp)
                            {
                                return Err("请检查模型温度范围".into());
                            }
                            model[k] = json!(temp)
                        } else {
                            let value = num(&model[k]);
                            if value == 0 {
                                return Err("上下文和输出限制须为正整数".into());
                            }
                            model[k] = json!(value)
                        }
                    }
                }
                let lib = &mut self.root["lib"];
                lib["size"] = json!(size);
                lib["goal"] = json!(goal);
                lib["model"] = ps[0]["model"].clone();
                lib["endpoint"] = ps[0]["endpoint"].clone();
                lib["ai"] = prefs["ai"].take();
                self.root["savedKeys"] = self.root["keys"].take();
                self.overlay = self.back;
                self.dirty = true;
            }
            "profile" => self.profile = i,
            "newprofile" | "dupprofile" => {
                let mut obj = if cmd == "dupprofile" {
                    p.clone()
                } else {
                    json!({"model":"","protocol":"chat","endpoint":"","provider":"custom"})
                };
                let id = uid();
                if cmd == "dupprofile" {
                    obj["name"] = json!(format!("{} 副本", model_name(&obj)));
                    self.root["keys"][&id] = self.root["keys"][&pid].clone()
                }
                obj["id"] = json!(id);
                let list = vec_mut(self.at(&profiles));
                if list.len() == 1
                    && s(&list[0]["model"]).is_empty()
                    && s(&list[0]["endpoint"]).is_empty()
                {
                    list.clear()
                }
                list.push(obj);
                self.profile = list.len() - 1;
            }
            "setdefault" => {
                let idx = self.profile;
                let ps = vec_mut(self.at(&profiles));
                let item = ps.remove(idx);
                ps.insert(0, item);
                self.profile = 0
            }
            "delprofile" => {
                if confirm(h, "删除该模型并解除分工绑定？") {
                    let idx = self.profile;
                    let ps = vec_mut(self.at(&profiles));
                    ps.remove(idx);
                    if ps.is_empty() {
                        ps.push(json!({"id":uid(),"protocol":"chat","model":"","endpoint":""}))
                    }
                    self.profile = 0;
                    self.root["keys"][&pid] = json!("");
                    let ai = self.at(AI);
                    fn unbind(scope: &mut V, id: &str) {
                        if let Some(m) = scope["routes"].as_object_mut() {
                            m.retain(|_, v| s(v) != id)
                        }
                    }
                    unbind(&mut ai["global"], &pid);
                    if let Some(books) = ai["books"].as_object_mut() {
                        for x in books.values_mut() {
                            unbind(x, &pid)
                        }
                    }
                }
            }
            "provider" => {
                let preset = self.cat["providers"][i].clone();
                self.clear_key();
                self.put(&pp,json!({"id":pid,"model":"","provider":preset["id"],"endpoint":preset["endpoint"],"protocol":preset["protocol"],"exact":false}));
                self.root["tmp"]["models"] = json!([]);
            }
            "protocol" => {
                let protocol = self.cat["protocols"][i]["id"].clone();
                self.put(&format!("{pp}/protocol"), protocol);
                self.put(&format!("{pp}/exact"), json!(false));
            }
            "exact" => {
                let exact = net::exact(p);
                self.put(&format!("{pp}/exact"), json!(!exact));
            }
            "reason" => {
                self.put(
                    &format!("{pp}/reasoning"),
                    json!(["", "low", "medium", "high"][i]),
                );
            }
            "modelchoice" => {
                if i > 0 {
                    let val = self.models()[i - 1].clone();
                    let p = self.at(&pp);
                    p["model"] = val["id"].clone();
                    p["catalogCapacity"] = val["capacity"].clone();
                    p["catalogContext"] = val["context"].clone();
                }
            }
            "models" | "test" => {
                let profile = p.clone();
                let key = s(&self.root["keys"][&pid]).to_owned();
                let list = cmd == "models";
                self.run_job(cmd, move || {
                    if list {
                        net::models(&profile, &key)
                    } else {
                        net::generate(&profile, &key, "", "仅回复 OK").map(|_| "连接成功".into())
                    }
                })?
            }
            "skill" => self.skill = i,
            "newskill" | "loadskill" => {
                let skills = self.skills(self.value(AI), self.local);
                let mut name = "新写作规则".to_owned();
                let mut content = String::new();
                if cmd == "loadskill" {
                    let Some(path) = file(h, false, "", "md") else {
                        return Ok(());
                    };
                    content = local_skill(&path)?;
                    name = path
                        .file_stem()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .into_owned();
                } else if arg == "copy" {
                    let x = &skills[self.skill];
                    name = format!("{} 副本", s(&x["name"]));
                    content = s(&x["content"]).into()
                }
                self.skill = skills.len();
                vec_mut(self.at(&format!("{sp}/skills")))
                    .push(json!({"id":uid(),"name":name,"content":content}));
            }
            "github" => {
                let addr = s(self.value("/tmp/github")).to_string();
                self.run_job("github", move || net::skill(&addr))?
            }
            "delskill" => {
                let path = self.skill_path();
                if !path.is_empty() && confirm(h, "移除该自定义 Skill？") {
                    let id = s(&self.value(&path)["id"]).to_owned();
                    vec_mut(self.at(&format!("{sp}/skills"))).retain(|v| s(&v["id"]) != id);
                    let ai = self.at(AI);
                    if let Some(map) = ai["global"]["bindings"].as_object_mut() {
                        map.retain(|_, v| s(v) != id)
                    }
                    if let Some(books) = ai["books"].as_object_mut() {
                        for x in books.values_mut() {
                            if let Some(map) = x["bindings"].as_object_mut() {
                                map.retain(|_, v| s(v) != id)
                            }
                        }
                    }
                    self.skill = 0;
                }
            }
            "routes" | "bindings" => {
                let opts = self.binding_options(cmd);
                let map = self.at(&format!("{sp}/{cmd}"));
                if i == 0 {
                    if let Some(m) = map.as_object_mut() {
                        m.remove(arg);
                    }
                } else {
                    map[arg] = json!(opts[i].0)
                }
            }
            "tpl" => self.task = i,
            "reset" => {
                if let Some(map) = self.at(&format!("{sp}/templates")).as_object_mut() {
                    map.remove(&task);
                }
            }
            _ => {}
        }
        if matches!(
            cmd,
            "profile" | "newprofile" | "dupprofile" | "delprofile" | "provider" | "protocol"
        ) {
            self.root["tmp"]["models"] = json!([]);
            self.root["tmp"]["result"] = json!("");
        }
        Ok(())
    }
    fn models(&self) -> &[V] {
        let models = arr(self.value("/tmp/models"));
        if !models.is_empty() {
            return models;
        }
        let p = self.value(&self.pp());
        arr(&find(&self.cat["providers"], s(&p["provider"]))["models"])
    }
    pub fn settings(&self, u: &mut Ui) {
        let w = u.w;
        let h = u.h;
        let x = 232;
        let y = 166;
        let rw = w - x - 52;
        let r = x + rw;
        let half = (rw - 18) / 2;
        let bottom = h - 80;
        u.txt("偏好设置", 222, 17, 260, -21, INK);
        if self.job.is_some() {
            u.btn("canceljob", "停止等待", w - 345, 18, 102, 3)
        }
        u.btn("dismiss", "取消", w - 228, 18, 78, 0);
        u.btn("applyprefs", "保存设置", w - 138, 18, 114, 1);
        u.card(18, 93, 168, h - 147);
        u.card(204, 93, w - 225, h - 147);
        for (i, title) in ["常规", "API 设置", "写作 Skill", "提示词模板", "分工模型"]
            .iter()
            .enumerate()
        {
            u.btn(
                &format!("pref|{i}"),
                title,
                30,
                116 + i as i32 * 52,
                144,
                if i == self.setting { 7 } else { 8 },
            )
        }
        if self.setting >= 2 && self.page == "book" {
            u.btn(
                "scope",
                if self.local {
                    "仅本书 · 切换全局"
                } else {
                    "全局 · 切换本书"
                },
                r - 174,
                110,
                174,
                2,
            )
        }
        let sp = self.scope();
        let ai = self.value(AI);
        let scope = self.value(&sp);
        let title = [
            "写作习惯",
            "API 设置",
            "写作规则与阶段绑定",
            "任务提示词",
            "按阶段选择模型",
        ][self.setting];
        u.txt(title, x, 108, rw - 190, -21, INK);
        match self.setting {
            0 => {
                self.field(u, "/tmp/prefs/goal", "每日目标  ·  字", "", x, y, half, 34);
                self.field(
                    u,
                    "/tmp/prefs/size",
                    "正文字号  ·  14 至 28",
                    "",
                    x + half + 18,
                    y,
                    half,
                    34,
                );
                u.txt("本地书库", x, 294, rw, -17, INK);
                u.txt(
                    r"%LOCALAPPDATA%\com.waterha.xincheng.native\library.json",
                    x,
                    341,
                    rw,
                    15,
                    GREEN,
                );
                u.txt(
                    "原生版首次启动时复制旧版书库，之后两份书库各自保存。",
                    x,
                    387,
                    rw,
                    14,
                    MUTE,
                );
                u.txt(
                    "每次启动会保留上次书库为 previous.json。建议定期导出 JSON 备份。",
                    x,
                    423,
                    rw,
                    14,
                    MUTE,
                );
                u.txt("API Key 只在内存中保留，退出即清空。", x, 459, rw, 14, MUTE);
            }
            1 => {
                let pp = self.pp();
                let p = self.value(&pp);
                let profiles = arr(&ai["profiles"])
                    .iter()
                    .enumerate()
                    .map(|(i, p)| {
                        format!(
                            "{} · {}",
                            if i == 0 { "默认" } else { "模型" },
                            model_name(p)
                        )
                    })
                    .collect::<Vec<_>>();
                u.select("profile", &profiles, self.profile, x, 156, rw - 372, 34);
                for (i, (cmd, l)) in [
                    ("newprofile", "＋ 添加"),
                    ("dupprofile", "复制"),
                    ("setdefault", "设为默认"),
                    ("delprofile", "删除"),
                ]
                .iter()
                .enumerate()
                {
                    u.btn(
                        cmd,
                        l,
                        r - 362 + i as i32 * 92,
                        156,
                        84,
                        if i == 3 { 3 } else { 0 },
                    )
                }
                let right = x + half + 18;
                let roomy = h >= 734;
                let gap = if roomy { 32 } else { 0 };
                let details = if roomy { 94 } else { 0 };
                if roomy {
                    u.txt("服务商", x, 201, half, 14, MUTE);
                    u.txt("接口协议", right, 201, half, 14, MUTE);
                    u.box_(x, 417, rw, 1, EDGE);
                    u.txt("模型参数", x, 428, 132, -16, INK);
                    u.txt("选填，留空使用默认值", x + 93, 430, rw - 105, 13, MUTE);
                }
                let presets = &self.cat["providers"];
                let protocols = &self.cat["protocols"];
                u.select(
                    "provider",
                    &names(presets),
                    selected(
                        presets,
                        if s(&p["provider"]).is_empty() {
                            "custom"
                        } else {
                            s(&p["provider"])
                        },
                    ),
                    x,
                    204 + gap,
                    half,
                    34,
                );
                u.select(
                    "protocol",
                    &names(protocols),
                    selected(protocols, s(&p["protocol"])),
                    right,
                    204 + gap,
                    half,
                    34,
                );
                let line = |u: &mut Ui, k: &str, title: &str, xx: i32, yy: i32, ww: i32| {
                    u.txt(title, xx, yy, 113, 14, MUTE);
                    let path = if k == "key" {
                        format!("/keys/{}", s(&p["id"]))
                    } else {
                        format!("{pp}/{k}")
                    };
                    u.edit(
                        &path,
                        &text(self.value(&path)),
                        xx + 113,
                        yy,
                        ww - 113,
                        32,
                        14,
                    )
                };
                line(u, "endpoint", "接口地址", x, 248 + gap, rw - 137);
                u.btn(
                    "exact",
                    if net::exact(p) {
                        "完整地址"
                    } else {
                        "Base URL"
                    },
                    r - 125,
                    248 + gap,
                    125,
                    2,
                );
                line(u, "key", "API Key", x, 291 + gap, rw - 137);
                u.btn("models", "获取模型", r - 125, 291 + gap, 125, 0);
                line(u, "model", "模型名称", x, 334 + gap, rw - 202);
                let mut names = vec!["选择可用模型".into()];
                names.extend(self.models().iter().map(|m| s(&m["id"]).to_string()));
                u.select("modelchoice", &names, 0, r - 193, 334 + gap, 193, 34);
                line(u, "name", "模型别名", x, 377 + details, half);
                line(u, "temperature", "温度", right, 377 + details, half);
                line(u, "context", "上下文窗口", x, 420 + details, half);
                line(u, "maxTokens", "最大输出", right, 420 + details, half);
                line(u, "capacity", "输出容量", x, 463 + details, half);
                u.txt("推理强度", right, 463 + details, 106, 14, MUTE);
                let opts = ["", "low", "medium", "high"];
                u.select(
                    "reason",
                    &["默认".into(), "低".into(), "中".into(), "高".into()],
                    opts.iter()
                        .position(|k| *k == s(&p["reasoning"]))
                        .unwrap_or(0),
                    right + 113,
                    463 + details,
                    half - 113,
                    34,
                );
                u.btn("test", "测试连接", x, 511 + details, 116, 2);
                u.txt(
                    if self.job.is_some() {
                        "请求中…"
                    } else {
                        s(self.value("/tmp/result"))
                    },
                    x + 130,
                    514 + details,
                    rw - 132,
                    14,
                    GREEN,
                );
                if h > 663 && h - details > 654 {
                    u.txt("切换服务商或修改地址后需重新填写密钥。测试连接会发送简短消息，可能产生费用。",x,565+details,rw,13,MUTE)
                }
            }
            2 | 4 => {
                let skill = self.setting == 2;
                let cmd = if skill { "bindings" } else { "routes" };
                let opts = self.binding_options(cmd);
                let labels = opts.iter().map(|x| x.1.clone()).collect::<Vec<_>>();
                let col = if skill { (rw - 24) / 3 } else { rw };
                for (i, st) in arr(&self.cat["stages"]).iter().enumerate() {
                    let key = s(&st["id"]);
                    let xx = if skill {
                        x + (i % 3) as i32 * (col + 12)
                    } else {
                        x
                    };
                    let yy = y + if skill {
                        (i / 3) as i32 * 72
                    } else {
                        i as i32 * 73
                    };
                    let idx = opts
                        .iter()
                        .position(|x| x.0 == scope[cmd][key])
                        .unwrap_or(0);
                    u.txt(s(&st["name"]), xx, yy - 8, col, 14, MUTE);
                    u.select(&format!("{cmd}|{key}"), &labels, idx, xx, yy + 19, col, 34);
                }
                if skill {
                    let skills = self.skills(ai, self.local);
                    u.select(
                        "skill",
                        &skills
                            .iter()
                            .map(|v| s(&v["name"]).to_string())
                            .collect::<Vec<_>>(),
                        self.skill,
                        x,
                        312,
                        rw - 350,
                        34,
                    );
                    let spath = self.skill_path();
                    for (i, (cmd, l)) in [
                        ("newskill", "新建"),
                        ("newskill|copy", "复制"),
                        ("loadskill", "本地导入"),
                        ("delskill", "删除"),
                    ]
                    .iter()
                    .enumerate()
                    {
                        u.btn(
                            cmd,
                            l,
                            r - 342 + i as i32 * 88,
                            312,
                            80,
                            if i == 3 && spath.is_empty() { 4 } else { 0 },
                        )
                    }
                    let item = &skills[self.skill];
                    let editable = !spath.is_empty();
                    let y = if editable {
                        u.edit(
                            &format!("{spath}/name"),
                            s(&item["name"]),
                            x,
                            357,
                            rw,
                            34,
                            15,
                        );
                        403
                    } else {
                        357
                    };
                    u.edit(
                        if editable {
                            format!("{spath}/content")
                        } else {
                            "!skill".into()
                        }
                        .as_str(),
                        s(&item["content"]),
                        x,
                        y,
                        rw,
                        bottom - y - 39,
                        15,
                    );
                    u.edit(
                        "/tmp/github",
                        s(self.value("/tmp/github")),
                        x,
                        bottom - 24,
                        rw - 163,
                        32,
                        14,
                    );
                    u.btn("github", "从 GitHub 导入", r - 150, bottom - 24, 150, 2);
                }
            }
            3 => {
                let ts = &self.cat["tasks"];
                let t = &ts[self.task];
                let id = s(&t["id"]);
                let path = format!("{sp}/templates/{id}");
                u.select("tpl", &names(ts), self.task, x, 162, rw - 157, 34);
                u.btn("reset", "恢复继承", r - 147, 162, 147, 0);
                for (k, label, yy, hh) in [
                    ("role", "系统角色", 220, 62),
                    ("guidance", "任务指导", 334, bottom - 425),
                ] {
                    let v = [
                        &scope["templates"][id][k],
                        &ai["global"]["templates"][id][k],
                        &t[k],
                    ]
                    .into_iter()
                    .find(|v| v.is_string())
                    .unwrap();
                    u.txt(label, x, yy, rw, -14, INK);
                    u.edit(&format!("{path}/{k}"), s(v), x, yy + 33, rw, hh, 15);
                }
                u.txt("可用变量    {{title}}  {{genre}}  {{volume}}  {{chapter}}  {{outline}}  {{value}}  {{instruction}}",x,bottom-43,rw,13,MUTE);
            }
            _ => {}
        }
    }
}
