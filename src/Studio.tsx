import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronUp,
  ChevronDown,
  Trash2,
  PenLine,
  Plus,
  Settings,
  Download,
  Sparkles,
  Maximize2,
  Minimize2,
  BookOpen,
  FileText,
  History,
  LibraryBig,
} from "lucide-react";
import {
  type Book,
  type Library,
  type Item,
  type Volume,
  type Arc,
  type Chapter,
  snapshot,
  checks,
  steps,
  genres,
  chapter,
  arc,
  volume,
  item,
  current,
  words,
  chapters,
  day,
  chars,
  fmt,
  label,
  download,
  backup,
  manuscript,
} from "./model";
import { Assistant, type Request } from "./Assistant";
import { Cover, Dialog } from "./ui";
type Props = {
  book: Book;
  lib: Library;
  save: () => void;
  back: () => void;
  status: string;
  settings: () => void;
  edit: () => void;
};
const titles = ["作品设定", "全书大纲", "分篇规划", "正文创作", "收尾与通读"];
export function Studio({
  book: b,
  lib,
  save,
  back,
  status,
  settings,
  edit,
}: Props) {
  const [focus, setFocus] = useState(false),
    [request, setRequest] = useState<Request>(),
    [reading, setReading] = useState(b.done && b.step === 4),
    [versions, showVersions] = useState(false),
    [preview, selectVersion] = useState(0);
  const { v, a, c } = current(b),
    all = chapters(b),
    idx = all.indexOf(c),
    s = b.step,
    indices = new Map(all.map((ch, i) => [ch, i]));
  const vi = b.volumes.indexOf(v),
    ai = v?.arcs.indexOf(a);
  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") setFocus(false);
    }
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  function update() {
    b.modified = Date.now();
    b.done = false;
    save();
  }
  function go(i: number) {
    b.step = i;
    setFocus(false);
    setReading(false);
    save();
    window.scrollTo(0, 0);
  }
  function choose(v: Volume, a?: Arc, c?: Chapter) {
    b.volume = v.id;
    b.arc = a?.id || "";
    b.chapter = c?.id || "";
    save();
  }
  function write(v: Volume, a: Arc, c?: Chapter) {
    choose(v, a, c);
    go(3);
  }
  function addChapter(v: Volume, a: Arc) {
    const next = chapter();
    a.chapters.push(next);
    write(v, a, next);
    update();
  }
  function jump(next: Chapter) {
    for (const x of b.volumes)
      for (const y of x.arcs)
        if (y.chapters.includes(next)) return write(x, y, next);
  }
  function text<K extends string>(
    obj: Record<K | "title", string>,
    key: K,
    name: string,
    hint: string,
    rows = 3,
  ) {
    const change = (value: string) => {
      obj[key] = value;
      update();
    };
    return (
      <div className="field">
        <div className="row between">
          <b>{name}</b>
          {assist(
            key === "summary" && obj.title ? obj.title + " · " + name : name,
            obj[key],
            change,
          )}
        </div>
        <textarea
          aria-label={name}
          value={obj[key]}
          onChange={(e) => change(e.target.value)}
          rows={rows}
          placeholder={hint}
        />
      </div>
    );
  }
  function assist(field: string, value: string, change: (s: string) => void) {
    return (
      <button
        className="ai"
        onClick={() => setRequest({ field, value, change })}
      >
        <Sparkles />
        AI 辅助
      </button>
    );
  }
  function editList<T extends Item>(
    items: T[],
    unit: string,
    create: () => T,
    hint: string,
    after?: (x: T) => ReactNode,
  ) {
    const role = unit === "角色";
    return (
      <>
        <div className="row between">
          <h3>
            {role ? "角色档案" : unit === "卷" ? "分卷大纲" : "篇目规划"} ·{" "}
            {items.length}
          </h3>
          <button
            className="outline"
            onClick={() => {
              const x = create();
              items.push(x);
              if (unit === "卷") choose(x as unknown as Volume);
              if (unit === "篇") choose(v, x as unknown as Arc);
              update();
              requestAnimationFrame(() =>
                document.getElementById(x.id)?.focus(),
              );
            }}
          >
            <Plus />
            {role ? "添加角色" : unit === "卷" ? "新建分卷" : "新建篇目"}
          </button>
        </div>
        {items.map((x, i) => (
          <div className="block" key={x.id}>
            <div className="row">
              <b>{role ? "姓名" : label(i, unit, "")}</b>
              <input
                className="grow"
                id={x.id}
                aria-label={role ? "角色姓名" : unit + "名"}
                value={x.title}
                onChange={(e) => {
                  x.title = e.target.value;
                  update();
                }}
                placeholder={role ? "角色姓名" : unit + "名"}
              />
              {actions(items, x, i)}
            </div>
            {text(
              x,
              "summary",
              role ? "角色小传" : unit === "卷" ? "本卷走向" : "本篇走向",
              hint,
            )}
            {after?.(x)}
          </div>
        ))}
      </>
    );
  }
  function actions<T extends Item>(items: T[], x: T, i: number) {
    const move = (j: number) => {
      const { v, a, c } = current(b);
      if (v) choose(v, a, c);
      items.splice(i, 1);
      items.splice(j, 0, x);
      update();
    };
    return (
      <div className="actions">
        <button
          className="icon"
          aria-label="上移"
          disabled={!i}
          onClick={() => move(i - 1)}
        >
          <ChevronUp />
        </button>
        <button
          className="icon"
          aria-label="下移"
          disabled={i === items.length - 1}
          onClick={() => move(i + 1)}
        >
          <ChevronDown />
        </button>
        <button
          className="icon danger"
          aria-label="删除"
          onClick={() => {
            if (
              confirm(
                "确定永久删除「" +
                  (x.title || "未命名") +
                  "」及其下的全部内容？此操作无法撤销。",
              )
            ) {
              items.splice(i, 1);
              update();
            }
          }}
        >
          <Trash2 />
        </button>
      </div>
    );
  }
  function body(value: string, restore = false) {
    const delta = chars(value) - chars(c.body);
    if (delta > 0 && !restore) lib.log[day()] = (lib.log[day()] || 0) + delta;
    c.body = value;
    c.checked = false;
    b.tasks[3] = false;
    update();
  }
  const empty = (msg: string, i: number) => (
    <div className="empty">
      <BookOpen />
      {msg}
      <button className="primary" onClick={() => go(i)}>
        前往{steps[i]}
        <ArrowRight />
      </button>
    </div>
  );
  const reference = (name: string, value?: string, expanded = false) => (
    <details open={expanded}>
      <summary>{name}</summary>
      <div className="pre">{value || "尚未填写"}</div>
    </details>
  );
  return (
    <div className={"studio" + (focus ? " focus" : "")}>
      <header className="studiohead">
        <button onClick={back}>
          <ArrowLeft />
          书架
        </button>
        <strong>{b.title}</strong>
        <button className="icon" aria-label="编辑书籍" onClick={edit}>
          <PenLine />
        </button>
        <div className="spacer" />
        <small>{status}</small>
        <button
          className="icon"
          aria-label="导出备份"
          title="导出备份"
          onClick={() => backup(b)}
        >
          <Download />
        </button>
        <button className="icon" aria-label="偏好设置" onClick={settings}>
          <Settings />
        </button>
      </header>
      <nav className="steps">
        {steps.map((name, i) => (
          <button
            key={name}
            className={i === s ? "selected" : ""}
            onClick={() => go(i)}
          >
            <span>{i + 1}</span>
            {name}
          </button>
        ))}
      </nav>
      <main className={"workspace" + (s === 3 ? " wide" : "")}>
        <header className="sectionhead">
          <h1>{titles[s]}</h1>
          <div className="row">
            {s === 3 && c && (
              <button className="outline" onClick={() => setFocus(!focus)}>
                {focus ? <Minimize2 /> : <Maximize2 />}
                {focus ? "退出专注" : "专注写作"}
              </button>
            )}
            {s < 4 && (
              <button className="primary" onClick={() => go(s + 1)}>
                下一步 · {steps[s + 1]}
                <ArrowRight />
              </button>
            )}
          </div>
        </header>
        {s === 0 && (
          <>
            <div className="panel">
              <div className="row identity">
                <Cover {...b} />
                <div className="grow">
                  <h2>{b.title}</h2>
                  <button className="link" onClick={edit}>
                    编辑书名与封面
                  </button>
                </div>
                <label>
                  类型
                  <input
                    list="types"
                    maxLength={16}
                    value={b.genre}
                    placeholder="选择或输入类型"
                    onChange={(e) => {
                      b.genre = e.target.value;
                      update();
                    }}
                  />
                </label>
                <datalist id="types">
                  {genres.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </datalist>
              </div>
              {text(
                b,
                "rules",
                "全局写作要求",
                "叙事视角、文风、节奏、篇幅和需要避免的写法…",
              )}
              {text(
                b,
                "world",
                "世界观",
                "这个世界遵循什么规则？有哪些地域、势力与特殊能力？",
                4,
              )}
              {text(
                b,
                "background",
                "故事背景",
                "在故事开始之前发生了什么？谁打破了平静？",
                4,
              )}
            </div>
            <div className="panel">
              {editList(
                b.cast,
                "角色",
                () => item(),
                "身份、性格、动机、人物关系和成长轨迹…",
              )}
            </div>
          </>
        )}
        {s === 1 && (
          <>
            <div className="panel">
              {text(
                b,
                "outline",
                "整本故事走向",
                "从故事的起点到结局，写下核心矛盾、重要转折与高潮…",
                6,
              )}
            </div>
            <div className="panel">
              {editList(
                b.volumes,
                "卷",
                () => volume(),
                "本卷的主要事件、转折与收束…",
                (x) => (
                  <button
                    className="link"
                    onClick={() => {
                      choose(x);
                      go(2);
                    }}
                  >
                    规划本卷 · {x.arcs.length} 篇<ArrowRight />
                  </button>
                ),
              )}
            </div>
          </>
        )}
        {s === 2 &&
          (v ? (
            <>
              <div className="panel">
                <label>
                  选择分卷
                  <select
                    value={v.id}
                    onChange={(e) =>
                      choose(b.volumes.find((x) => x.id === e.target.value)!)
                    }
                  >
                    {b.volumes.map((x, i) => (
                      <option key={x.id} value={x.id}>
                        {label(i, "卷", x.title)}（{x.arcs.length} 篇）
                      </option>
                    ))}
                  </select>
                </label>
                {reference("本卷走向", v.summary, true)}
                {reference("全书大纲", b.outline)}
              </div>
              <div className="panel">
                {editList(
                  v.arcs,
                  "篇",
                  () => arc(),
                  "这一篇如何展开？记录情节节点、人物选择和悬念…",
                  (x) => (
                    <button className="link" onClick={() => write(v, x)}>
                      进入正文 · {x.chapters.length} 章<ArrowRight />
                    </button>
                  ),
                )}
              </div>
            </>
          ) : (
            empty("先在大纲中建立分卷", 1)
          ))}
        {s === 3 &&
          (v ? (
            <div className="writingdesk">
              <section className="panel tree">
                <h3>
                  <LibraryBig />
                  章节目录
                </h3>
                {b.volumes.map((x, i) => (
                  <div key={x.id}>
                    <b>{label(i, "卷", x.title)}</b>
                    {!x.arcs.length && (
                      <button
                        className="link"
                        onClick={() => {
                          choose(x);
                          go(2);
                        }}
                      >
                        规划本卷
                      </button>
                    )}
                    {x.arcs.map((y, j) => (
                      <div key={y.id}>
                        <button
                          className={"branch" + (a === y ? " link" : "")}
                          onClick={() => choose(x, y)}
                        >
                          {label(j, "篇", y.title)}
                        </button>
                        {y.chapters.map((z) => (
                          <button
                            key={z.id}
                            className={"leaf" + (z === c ? " active" : "")}
                            onClick={() => write(x, y, z)}
                          >
                            {label(indices.get(z)!, "章", z.title)}
                          </button>
                        ))}
                        <button
                          className="link add"
                          onClick={() => addChapter(x, y)}
                        >
                          <Plus />
                          新建章节
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </section>
              {a ? (
                c ? (
                  <section key={c.id} className="panel paper">
                    <small>
                      {label(vi, "卷", v.title)}　/　{label(ai, "篇", a.title)}
                    </small>
                    <div className="row chaptertitle">
                      <b>{label(idx, "章", "")}</b>
                      <input
                        className="grow"
                        aria-label="章节标题"
                        placeholder="章节标题"
                        value={c.title}
                        onChange={(e) => {
                          c.title = e.target.value;
                          update();
                        }}
                      />
                      {actions(a.chapters, c, a.chapters.indexOf(c))}
                    </div>
                    <div className="row between">
                      <small>本章 {fmt(chars(c.body))} 字</small>
                      <div className="row">
                        <button
                          className="ai"
                          onClick={() => {
                            showVersions(true);
                            selectVersion(0);
                          }}
                        >
                          <History />
                          版本
                        </button>
                        {assist("章节正文", c.body, (value) => {
                          snapshot(c);
                          body(value);
                        })}
                      </div>
                    </div>
                    <textarea
                      className="body"
                      aria-label="章节正文"
                      style={{ fontSize: lib.size }}
                      placeholder="写下这一章的第一句话…"
                      value={c.body}
                      onChange={(e) => body(e.target.value)}
                    />
                    <div className="row between">
                      <button
                        disabled={!idx}
                        onClick={() => jump(all[idx - 1])}
                      >
                        <ArrowLeft />
                        上一章
                      </button>
                      {all[idx + 1] ? (
                        <button onClick={() => jump(all[idx + 1])}>
                          下一章
                          <ArrowRight />
                        </button>
                      ) : (
                        <button
                          className="link"
                          onClick={() => addChapter(v, a)}
                        >
                          <Plus />
                          新建章节
                        </button>
                      )}
                    </div>
                  </section>
                ) : (
                  <div className="empty panel">
                    {label(ai, "篇", a.title)}
                    <button
                      className="primary"
                      onClick={() => addChapter(v, a)}
                    >
                      <Plus />
                      新建章节
                    </button>
                  </div>
                )
              ) : (
                empty("这一卷还没有篇目", 2)
              )}
              <section className="panel ref">
                <h3>写作参考</h3>
                {reference("本篇走向", a?.summary, true)}
                {c && text(c, "summary", "本章提要", "本章要推进的情节…")}
                {reference("本卷走向", v.summary)}
                {reference("整本故事走向", b.outline)}
                {reference("全局写作要求", b.rules)}
                {reference("世界观", b.world)}
                {reference("故事背景", b.background)}
                {reference(
                  "角色档案",
                  b.cast.map((x) => x.title + "：" + x.summary).join("\n\n"),
                )}
                {reference("前章末尾", all[idx - 1]?.body.slice(-800))}
                {reference(
                  "灵感笔记",
                  lib.notes.map((x) => x.title + "\n" + x.body).join("\n\n"),
                )}
              </section>
            </div>
          ) : (
            empty("先建立分卷，再规划篇目", 1)
          ))}
        {s === 4 && (
          <>
            <div className="panel">
              <div className="row between wrap">
                <h3>
                  {fmt(words(b))} 字 · {all.length} 章
                </h3>
                <button
                  className="outline"
                  onClick={() => download(b.title + ".txt", manuscript(b))}
                >
                  <FileText />
                  导出正文 TXT
                </button>
              </div>
              {text(
                b,
                "ending",
                "收尾笔记",
                "结局是否回应了开篇？还有哪些伏笔需要处理？",
                4,
              )}
              {checks.map((t, i) => (
                <label key={t} className="check">
                  <input
                    type="checkbox"
                    checked={b.tasks[i]}
                    onChange={() => {
                      b.tasks[i] = !b.tasks[i];
                      update();
                    }}
                  />
                  {t}
                </label>
              ))}
              <footer>
                <button
                  className="outline"
                  disabled={!all.length}
                  onClick={() => setReading(!reading)}
                >
                  <BookOpen />
                  {reading ? "收起全文" : "通读全书"}
                </button>
                <button
                  className="primary"
                  disabled={!b.done && !words(b)}
                  onClick={() => {
                    b.done = !b.done;
                    b.modified = Date.now();
                    save();
                  }}
                >
                  <Check />
                  {b.done ? "已完结 · 恢复创作" : "标记完结"}
                </button>
              </footer>
            </div>
            {reading && (
              <div className="panel reader">
                <h2>{b.title}</h2>
                <p>
                  已校对 {all.filter((x) => x.checked).length} / {all.length} 章
                </p>
                {b.volumes.map((x, i) => (
                  <section key={x.id}>
                    <h2>{label(i, "卷", x.title)}</h2>
                    {x.arcs.map((y, j) => (
                      <section key={y.id}>
                        <h3>{label(j, "篇", y.title)}</h3>
                        {y.chapters.map((z) => (
                          <section key={z.id}>
                            <h3>{label(indices.get(z)!, "章", z.title)}</h3>
                            <div className="pre" style={{ fontSize: lib.size }}>
                              {z.body || "（空章）"}
                            </div>
                            <div className="row between">
                              <label className="check">
                                <input
                                  type="checkbox"
                                  checked={z.checked}
                                  onChange={() => {
                                    z.checked = !z.checked;
                                    save();
                                  }}
                                />
                                本章已校对
                              </label>
                              <button
                                className="link"
                                onClick={() => write(x, y, z)}
                              >
                                修改本章
                                <PenLine />
                              </button>
                            </div>
                          </section>
                        ))}
                      </section>
                    ))}
                  </section>
                ))}
              </div>
            )}
          </>
        )}
        {s < 3 && (
          <footer>
            <button className="primary" onClick={() => go(s + 1)}>
              下一步 · {steps[s + 1]}
              <ArrowRight />
            </button>
          </footer>
        )}
      </main>
      {versions && c && (
        <Dialog title="章节版本" close={() => showVersions(false)}>
          <p className="muted">
            保留最近 10 份正文。采纳 AI 建议和恢复旧稿前，会自动保存当前正文。
          </p>
          <button
            className="outline"
            disabled={!c.body.trim() || c.body === c.versions[0]?.body}
            onClick={() => {
              snapshot(c);
              selectVersion(0);
              save();
            }}
          >
            <Plus />
            保存当前版本
          </button>
          {c.versions.length > 0 && (
            <>
              <label style={{ marginTop: 20 }}>
                版本预览
                <select
                  value={preview}
                  onChange={(e) => selectVersion(Number(e.target.value))}
                >
                  {c.versions.map((ver, i) => (
                    <option key={i} value={i}>
                      {new Date(ver.date).toLocaleString()} · {chars(ver.body)}{" "}
                      字
                    </option>
                  ))}
                </select>
              </label>
              <textarea
                aria-label="历史正文"
                rows={8}
                readOnly
                value={c.versions[preview].body}
              />
              <footer>
                <button
                  className="primary"
                  disabled={c.body === c.versions[preview].body}
                  onClick={() => {
                    const old = c.versions[preview].body;
                    snapshot(c);
                    body(old, true);
                    showVersions(false);
                  }}
                >
                  恢复此版本
                </button>
              </footer>
            </>
          )}
        </Dialog>
      )}
      {request && (
        <Assistant
          b={b}
          lib={lib}
          req={request}
          close={() => setRequest(undefined)}
          settings={settings}
        />
      )}
    </div>
  );
}
