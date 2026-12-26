import { useState, useReducer, type ChangeEvent } from "react";
import {
  SlidersHorizontal,
  Network,
  BookOpenText,
  ScrollText,
  Boxes,
  Plus,
  RotateCcw,
  Copy,
  Check,
  ChevronRight,
} from "lucide-react";
import { Models, profileLabel } from "./Models";
import { persistApiSettings } from "./apiSettings";
import { setNetworkProxy, validateProfile } from "./api";
import { desktop } from "./storage";
import { Dialog } from "./ui";
import { type Book, type Library, uid } from "./model";
import {
  config,
  stageIds,
  stages,
  tasks,
  taskIds,
  variables,
  builtins,
  builtin,
  templateError,
  emptyScope,
  sessionKeys,
  type Task,
  type Skill,
  type Scope,
} from "./writing";
import { pagekin, pagekinOptions } from "./pagekin";
import { PagekinLibrary } from "./PagekinLibrary";
import { localSkill, githubSkill } from "./skills";

const tabs = [
  ["常规", SlidersHorizontal],
  ["API 设置", Network],
  ["写作 Skill", BookOpenText],
  ["提示词模板", ScrollText],
  ["分工模型", Boxes],
] as const;
type Props = {
  lib: Library;
  book?: Book;
  save: () => void;
  close: () => void;
  initial?: number;
};
export function Preferences({ lib, book, save, close, initial = 0 }: Props) {
  const [tab, setTab] = useState(initial),
    [local, setLocal] = useState(false),
    [error, setError] = useState("");
  const [cfg] = useState(() => {
    const draft = structuredClone(config(lib));
    draft.proxy ??= { enabled: false, host: "", port: 7890 };
    if (book) draft.books[book.id] ??= emptyScope();
    return draft;
  });
  const [selected, setSelected] = useState(cfg.profiles[0].id);
  const [keys] = useState(() => new Map(sessionKeys));
  const [general] = useState(() => ({ size: lib.size, goal: lib.goal }));
  const [, refresh] = useReducer((n) => n + 1, 0);
  const [original, setOriginal] = useState(() =>
    JSON.stringify([cfg, general, [...keys]]),
  );
  const [entry, setEntry] = useState<Skill>();
  const changed = () => original !== JSON.stringify([cfg, general, [...keys]]);
  function saveApi() {
    persistApiSettings(lib, cfg, keys);
    setOriginal((previous) => {
      const baseline = JSON.parse(previous);
      baseline[0].profiles = structuredClone(cfg.profiles);
      baseline[0].proxy = structuredClone(cfg.proxy);
      baseline[2] = [...keys];
      const ids = new Set(cfg.profiles.map((profile) => profile.id));
      for (const scope of [
        baseline[0].global,
        ...(Object.values(baseline[0].books) as Array<{
          routes: Record<string, string>;
        }>),
      ])
        for (const [stage, id] of Object.entries(scope.routes))
          if (!ids.has(String(id))) delete scope.routes[stage];
      return JSON.stringify(baseline);
    });
    save();
    refresh();
  }
  const project = book && local;
  const scope = project ? cfg.books[book.id] : cfg.global;
  function dismiss() {
    if (!(entry || changed()) || confirm("放弃尚未保存的设置？")) close();
  }
  function submit() {
    try {
      if (entry) throw Error("请先在写作 Skill 中确认添加或取消编辑。");
      if (
        !Number.isInteger(general.goal) ||
        general.goal < 1 ||
        general.goal > 999999
      )
        throw Error("每日目标须为 1 至 999999 的整数。");
      if (
        cfg.proxy?.enabled &&
        (!cfg.proxy.host.trim() ||
          !Number.isInteger(cfg.proxy.port) ||
          cfg.proxy.port < 1 ||
          cfg.proxy.port > 65535)
      )
        throw Error("启用代理时，请填写有效的代理地址和 1 至 65535 的端口。");
      const configured = cfg.profiles.filter(
        (p) => p.model.trim() || p.endpoint.trim() || keys.get(p.id)?.trim(),
      );
      if (configured.length && configured.length !== cfg.profiles.length) {
        for (const p of cfg.profiles)
          if (!configured.includes(p)) unbind(p.id, "routes");
        cfg.profiles = configured;
      }
      for (const p of cfg.profiles) {
        p.model = p.model.trim();
        p.endpoint = p.endpoint.trim();
        p.name = p.name?.trim();
        if (!p.model && !p.endpoint && cfg.profiles.length === 1) continue;
        try {
          validateProfile(p);
        } catch (e) {
          setTab(1);
          setSelected(p.id);
          throw e;
        }
      }
      for (const group of [cfg.global, ...Object.values(cfg.books)]) {
        for (const id of taskIds) {
          const t = group.templates[id];
          if (t && templateError(t))
            throw Error(tasks[id][0] + " · " + templateError(t));
        }
      }
      sessionKeys.clear();
      for (const p of cfg.profiles) {
        p.apiKey = keys.get(p.id)?.trim() || "";
        sessionKeys.set(p.id, p.apiKey);
      }
      Object.assign(lib, general, {
        ai: cfg,
        endpoint: cfg.profiles[0].endpoint,
        model: cfg.profiles[0].model,
      });
      save();
      setNetworkProxy(cfg.proxy);
      close();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function unbind(id: string, field: "routes" | "bindings") {
    for (const group of [cfg.global, ...Object.values(cfg.books)])
      for (const key of stageIds)
        if (group[field][key] === id) delete group[field][key];
  }
  const choices = [
    ...builtins,
    ...cfg.global.skills,
    ...(project ? scope.skills : []),
  ];
  return (
    <Dialog title="偏好设置" close={dismiss} wide>
      <div className="settingsGrid">
        <nav>
          {tabs.map(([name, Icon], i) => (
            <button
              key={name}
              className={tab === i ? "active" : ""}
              onClick={() => {
                setTab(i);
                setError("");
              }}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="configPane" key={tab}>
          {tab >= 2 && (
            <div className="row between wrap">
              <h3>{tabs[tab][0]}</h3>
              <div className="segmented">
                <button
                  className={!project ? "active" : ""}
                  onClick={() => {
                    if (!entry) setLocal(false);
                    else setError("请先确认或取消 Skill 编辑");
                  }}
                >
                  全局
                </button>
                <button
                  disabled={!book}
                  title={book?.title || "请先打开一本书"}
                  className={project ? "active" : ""}
                  onClick={() => {
                    if (!entry) setLocal(true);
                    else setError("请先确认或取消 Skill 编辑");
                  }}
                >
                  仅本书
                </button>
              </div>
            </div>
          )}
          {tab >= 2 && (
            <small>
              {project
                ? "《" + book.title + "》的设置优先于全局。"
                : "全局设置对所有书籍生效。" +
                  (!book ? "打开书籍后可单独配置本书。" : "")}
            </small>
          )}
          {tab === 0 && (
            <>
              <h3>写作偏好</h3>
              <div className="two">
                <label>
                  每日目标（字）
                  <input
                    type="number"
                    min="1"
                    max="999999"
                    value={general.goal || ""}
                    onChange={(e) => {
                      general.goal = Number(e.target.value);
                      refresh();
                    }}
                  />
                </label>
                <label>
                  正文字号
                  <select
                    value={general.size}
                    onChange={(e) => {
                      general.size = Number(e.target.value);
                      refresh();
                    }}
                  >
                    {[16, 18, 20, 22, 24].map((s) => (
                      <option key={s} value={s}>
                        {s} px
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="direction">
                <h3>AI 写作助手</h3>
                <p>
                  先在「API
                  设置」中配置默认模型，再按需选择各阶段的写作规则、提示词和模型。
                </p>
                <button className="link" onClick={() => setTab(1)}>
                  配置 API →
                </button>
              </div>
              <p className="muted">
                {desktop ? (
                  <>
                    <b>Windows 桌面版</b>
                    <br />
                    新书保存在你选择的文件夹里。书架记录、旧书和全局设置保存在
                    %LOCALAPPDATA%\com.waterha.xincheng\library.json，包含本机保存的
                    API 设置。
                  </>
                ) : (
                  "数据和 API 设置保存在当前浏览器的本地存储中。"
                )}{" "}
                请定期从书籍菜单导出 JSON 备份。
              </p>
            </>
          )}
          {tab === 1 && (
            <>
              <Models
                profiles={cfg.profiles}
                selected={selected}
                select={setSelected}
                keys={keys}
                refresh={saveApi}
                remove={(id) => {
                  unbind(id, "routes");
                  keys.delete(id);
                  cfg.profiles = cfg.profiles.filter((p) => p.id !== id);
                  saveApi();
                }}
              />
              <small>
                API
                设置修改后自动保存在本机，重启后会恢复所选协议、地址、密钥与模型。
              </small>
              <details className="apiAdvanced">
                <summary>
                  <ChevronRight />
                  网络代理
                  <span className="muted">可连接需要代理的模型服务</span>
                </summary>
                <div className="two">
                  <label>
                    代理地址
                    <input
                      value={cfg.proxy?.host ?? ""}
                      placeholder="127.0.0.1"
                      spellCheck={false}
                      onChange={(e) => {
                        cfg.proxy!.host = e.target.value;
                        saveApi();
                      }}
                    />
                  </label>
                  <label>
                    代理端口
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={cfg.proxy?.port ?? 7890}
                      onChange={(e) => {
                        cfg.proxy!.port = Number(e.target.value) || 7890;
                        saveApi();
                      }}
                    />
                  </label>
                </div>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={cfg.proxy?.enabled ?? false}
                    onChange={(e) => {
                      cfg.proxy!.enabled = e.target.checked;
                      saveApi();
                    }}
                  />
                  启用 HTTP 代理
                </label>
                <small>
                  未启用手动代理时自动使用 Windows
                  系统代理，每次请求重新读取，无需在重启后重新填写。
                </small>
              </details>
            </>
          )}
          {tab === 2 && (
            <>
              <p className="muted">
                绑定后，该阶段生成时会自动带上规则。导入前请检查全文，只读取文字，不执行脚本。
              </p>
              {stageIds.map((id) => (
                <label className="binding" key={id}>
                  {stages[id]}
                  <select
                    value={scope.bindings[id] ?? "inherit"}
                    onChange={(e) => {
                      if (e.target.value === "inherit")
                        delete scope.bindings[id];
                      else scope.bindings[id] = e.target.value;
                      refresh();
                    }}
                  >
                    <option value="inherit">
                      {project
                        ? "跟随全局 · " +
                          ([...choices, ...pagekinOptions].find(
                            (x) => x.id === cfg.global.bindings[id],
                          )?.name || "不使用")
                        : "不使用"}
                    </option>
                    {project && <option value="">不使用</option>}
                    {(["zh", "en"] as const).map((language) => (
                      <optgroup
                        key={language}
                        label={
                          "Pagekin · " +
                          (language === "zh" ? "中文" : "English")
                        }
                      >
                        {pagekin.map((pair) => (
                          <option
                            key={pair[language].id}
                            value={pair[language].id}
                          >
                            {pair[language].name} · Pagekin
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    {choices.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {!entry && (
                <PagekinLibrary
                  scope={scope}
                  global={cfg.global}
                  copy={setEntry}
                  refresh={refresh}
                  key={project ? "project" : "global"}
                />
              )}
              <Skills
                scope={scope}
                all={choices}
                entry={entry}
                setEntry={setEntry}
                remove={(id) => {
                  unbind(id, "bindings");
                  scope.skills = scope.skills.filter((x) => x.id !== id);
                  refresh();
                }}
              />
            </>
          )}
          {tab === 3 && (
            <Templates scope={scope} global={cfg.global} refresh={refresh} />
          )}
          {tab === 4 && (
            <>
              <p className="muted">
                未指定的任务使用默认模型。删除服务后，相应分工将恢复继承。
              </p>
              {stageIds.map((id) => (
                <div key={id} className="route">
                  <label className="binding">
                    {stages[id]}
                    <select
                      value={scope.routes[id] ?? "inherit"}
                      onChange={(e) => {
                        if (e.target.value === "inherit")
                          delete scope.routes[id];
                        else scope.routes[id] = e.target.value;
                        refresh();
                      }}
                    >
                      <option value="inherit">
                        {project ? "跟随全局" : "跟随默认"} ·{" "}
                        {profileLabel(
                          (project &&
                            cfg.profiles.find(
                              (x) => x.id === cfg.global.routes[id],
                            )) ||
                            cfg.profiles[0],
                        )}
                      </option>
                      {cfg.profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {profileLabel(p)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>
                    {taskIds
                      .filter((k) => tasks[k][1] === id)
                      .map((k) => tasks[k][0])
                      .join("、")}
                  </small>
                </div>
              ))}
              <button className="link" onClick={() => setTab(1)}>
                <Plus />
                管理 API 设置
              </button>
            </>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="danger">
          {error}
        </p>
      )}
      <footer>
        <button onClick={dismiss}>取消</button>
        <button className="primary" onClick={submit}>
          <Check />
          保存设置
        </button>
      </footer>
    </Dialog>
  );
}

function Templates({
  scope,
  global,
  refresh,
}: {
  scope: Scope;
  global: Scope;
  refresh: () => void;
}) {
  const [id, select] = useState<Task>("blueprint");
  const own = scope.templates[id],
    parent = global.templates[id],
    t = own ?? parent ?? builtin(id);
  const change = (patch: Partial<typeof t>) => {
    scope.templates[id] = { ...t, ...patch };
    refresh();
  };
  return (
    <>
      <label>
        创作任务
        <select value={id} onChange={(e) => select(e.target.value as Task)}>
          {taskIds.map((key) => (
            <option key={key} value={key}>
              {tasks[key][0]} · {stages[tasks[key][1]]}
            </option>
          ))}
        </select>
      </label>
      <div className="row between">
        <small>
          当前来源 ·{" "}
          {own && scope !== global ? "本书" : parent ? "全局" : "内置"}
        </small>
        <button
          disabled={!own}
          className="link"
          onClick={() => {
            delete scope.templates[id];
            refresh();
          }}
        >
          <RotateCcw />
          {scope === global ? "恢复内置" : "恢复全局"}
        </button>
      </div>
      <label>
        系统角色
        <textarea
          aria-label="系统角色"
          rows={2}
          value={t.role}
          onChange={(e) => change({ role: e.target.value })}
        />
      </label>
      <label>
        任务指导
        <textarea
          aria-label="任务指导"
          rows={5}
          value={t.guidance}
          onChange={(e) => change({ guidance: e.target.value })}
        />
      </label>
      {templateError(t) && <p className="danger">{templateError(t)}</p>}
      <small>点击插入变量。书稿上下文和输出格式由系统自动补充。</small>
      <div className="chips">
        {Object.entries(variables).map(([k, name]) => (
          <button
            key={k}
            onClick={() => change({ guidance: t.guidance + "{{" + k + "}}" })}
          >
            {name}
          </button>
        ))}
      </div>
    </>
  );
}

function Skills({
  scope,
  all,
  entry,
  setEntry,
  remove,
}: {
  scope: Scope;
  all: Skill[];
  entry?: Skill;
  setEntry: (x?: Skill) => void;
  remove: (id: string) => void;
}) {
  const [url, setUrl] = useState(""),
    [busy, wait] = useState(false),
    [error, report] = useState("");
  async function inspect(load: () => Promise<Omit<Skill, "id">>) {
    wait(true);
    report("");
    try {
      setEntry({ id: uid(), ...(await load()) });
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function upload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length) inspect(() => localSkill(files));
  }
  const existing = scope.skills.find((x) => x.id === entry?.id);
  return (
    <div className="skillLibrary">
      <h3>星程内置与自定义 Skill</h3>
      {entry ? (
        <div className="block">
          <label>
            Skill 名称
            <input
              autoFocus
              value={entry.name}
              onChange={(e) => setEntry({ ...entry, name: e.target.value })}
            />
          </label>
          <label>
            写作规则
            <textarea
              rows={7}
              value={entry.content}
              onChange={(e) => setEntry({ ...entry, content: e.target.value })}
            />
          </label>
          <footer>
            <button onClick={() => setEntry()}>取消编辑</button>
            <button
              className="outline"
              disabled={
                !entry.name.trim() ||
                !entry.content.trim() ||
                new TextEncoder().encode(entry.content).length > 65536
              }
              onClick={() => {
                if (existing) Object.assign(existing, entry);
                else scope.skills.push(entry);
                setEntry();
              }}
            >
              {existing ? "确认修改" : "确认添加"}
            </button>
          </footer>
        </div>
      ) : (
        <>
          <div className="row wrap">
            <button
              className="outline"
              disabled={busy}
              onClick={() => setEntry({ id: uid(), name: "", content: "" })}
            >
              <Plus />
              新建 Skill
            </button>
            <label className="link">
              导入 SKILL.md
              <input
                hidden
                type="file"
                accept=".md,.txt,.markdown"
                onChange={upload}
              />
            </label>
            <label className="link">
              导入文件夹
              <input
                hidden
                type="file"
                {...{ webkitdirectory: "" }}
                onChange={upload}
              />
            </label>
          </div>
          <div className="row">
            <input
              aria-label="GitHub Skill 地址"
              placeholder="GitHub 仓库、文件夹或 SKILL.md 地址"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <button
              className="outline"
              disabled={!url || busy}
              onClick={() => inspect(() => githubSkill(url))}
            >
              {busy ? "读取中…" : "预览导入"}
            </button>
          </div>
          {error && <p className="danger">{error}</p>}
          {all.map((skill) => (
            <details key={skill.id}>
              <summary>
                {skill.name} ·{" "}
                {builtins.includes(skill)
                  ? "内置"
                  : scope.skills.includes(skill)
                    ? "自定义"
                    : "全局"}
              </summary>
              <p className="pre">{skill.content}</p>
              <div className="row">
                <button
                  className="link"
                  onClick={() =>
                    setEntry({
                      ...skill,
                      id: uid(),
                      name: skill.name + " 副本",
                    })
                  }
                >
                  <Copy />
                  复制
                </button>
                {scope.skills.includes(skill) && (
                  <>
                    <button onClick={() => setEntry({ ...skill })}>编辑</button>
                    <button
                      className="danger"
                      onClick={() => {
                        if (confirm("删除此 Skill 并解除相关绑定？"))
                          remove(skill.id);
                      }}
                    >
                      删除
                    </button>
                  </>
                )}
              </div>
            </details>
          ))}
        </>
      )}
    </div>
  );
}
