import { Characters } from "./CharacterPanel";
import { describeCharacter } from "./characters";
import { useEffect, useState } from "react";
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
  Maximize2,
  Minimize2,
  BookOpen,
  FileText,
  History,
  LibraryBig,
  LockKeyhole,
  Sparkles,
} from "lucide-react";
import {
  type Book,
  type Library,
  type Volume,
  type Chapter,
  snapshot,
  checks,
  steps,
  workflow,
  planned,
  described,
  volume,
  current,
  words,
  chapters,
  firstNumber,
  day,
  chars,
  fmt,
  label,
  download,
  backup,
  manuscript,
} from "./model";
import { GenreField } from "./GenreField";
import { Planning } from "./Planning";
import { VolumeGenerator } from "./VolumeGenerator";
import { VolumeAssignment } from "./VolumeAssignment";
import { WritingEditor, FormattedText } from "./WritingEditor";
import { assignedVolumes } from "./volumes";
import { unassignedVolume } from "./model";
import type { Task } from "./writing";
const fieldTasks: Record<string, Task> = {
  作品简介: "blurb",
  世界观: "world",
  本卷走向: "volume",
  章节大纲: "blueprint",
  收尾笔记: "ending",
};
import { Assist } from "./Assistant";
import { Dialog } from "./ui";
type Props = {
  book: Book;
  lib: Library;
  save: () => void;
  back: () => void;
  status: string;
  settings: (models?: boolean) => void;
  edit: () => void;
};
export const titles = [
  "作品设定",
  "全书大纲",
  "章节规划",
  "正文创作",
  "收尾与通读",
];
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
    [volumeGenerating, setVolumeGenerating] = useState(false),
    [reading, setReading] = useState(b.done && b.step === 4),
    [versions, showVersions] = useState(false),
    [preview, selectVersion] = useState(0);
  const { v, c } = current(b),
    all = chapters(b),
    idx = all.indexOf(c),
    { limit, hint } = workflow(b),
    s = Math.min(limit, b.step),
    indices = new Map(all.map((ch, i) => [ch, i]));
  const vi = b.volumes.indexOf(v);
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
    if (i > limit) return;
    if (i === 2 && s < 2) {
      const first =
        b.volumes.find((x) => !planned(x)) ??
        b.volumes[0] ??
        unassignedVolume(b);
      choose(
        first,
        first.chapters.find((x) => !described(x)),
      );
    }
    if (i === 3 && s < 3 && all.every((x) => !x.body.trim()))
      choose(b.volumes[0]);
    b.step = i;
    setFocus(false);
    setReading(false);
    save();
    window.scrollTo(0, 0);
  }
  const nextButton =
    s <= 2 ? (
      <div className="row wrap">
        {s === 0 ? (
          <>
            <button
              className="outline"
              disabled={limit < 2}
              title={limit < 2 ? hint : undefined}
              onClick={() => go(1)}
            >
              写分卷大纲
            </button>
            <button
              className="primary"
              disabled={limit < 2}
              title={limit < 2 ? hint : undefined}
              onClick={() => go(2)}
            >
              规划章节
              <ArrowRight />
            </button>
          </>
        ) : (
          <>
            <button className="outline" onClick={() => go(s === 1 ? 2 : 1)}>
              {s === 1 ? "去规划章节" : "去写分卷大纲"}
            </button>
            <button
              className="primary"
              disabled={limit < 3}
              title={limit < 3 ? hint : undefined}
              onClick={() => go(3)}
            >
              进入正文创作
              <ArrowRight />
            </button>
          </>
        )}
      </div>
    ) : (
      s < 4 && (
        <button
          className="primary"
          disabled={s >= limit}
          title={s >= limit ? hint : undefined}
          onClick={() => go(s + 1)}
        >
          下一步 · {steps[s + 1]}
          <ArrowRight />
        </button>
      )
    );
  function choose(v: Volume, c?: Chapter) {
    b.volume = v.id;
    b.chapter = c?.id || "";
    save();
  }
  function write(v: Volume, c: Chapter) {
    if (limit < 3) return;
    choose(v, c);
    go(3);
  }
  function jump(next: Chapter) {
    for (const x of b.volumes)
      if (x.chapters.includes(next)) return write(x, next);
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
      if (key === "blurb") {
        b.modified = Date.now();
        save();
      } else update();
    };
    return (
      <div className="field">
        <div className="row between">
          <b>
            {name}
            {key === "blurb" && <small>　选填 · AI 生成时不读取简介</small>}
          </b>
          <Assist
            field={
              key === "summary" && obj.title ? obj.title + " · " + name : name
            }
            task={fieldTasks[name] ?? "setting"}
            book={
              name === "本卷走向" && "id" in obj
                ? { ...b, volume: String(obj.id) }
                : undefined
            }
            value={obj[key]}
            change={change}
          />
        </div>
        <WritingEditor
          aria-label={name}
          value={obj[key]}
          onChange={(e) => change(e.target.value)}
          rows={rows}
          placeholder={hint}
        />
      </div>
    );
  }
  function editVolumes() {
    const items = assignedVolumes(b);
    const commit = () => {
      b.volumes = [...items, ...b.volumes.filter((v) => v.unassigned)];
    };
    return (
      <>
        <VolumeAssignment book={b} update={update} />
        <div className="row between">
          <h3>分卷大纲 · {items.length}</h3>
          <button
            className="outline"
            onClick={() => {
              const x = volume();
              items.push(x);
              commit();
              update();
              requestAnimationFrame(() =>
                document.getElementById(x.id)?.focus(),
              );
            }}
          >
            <Plus />
            新建分卷
          </button>
          <button className="outline" onClick={() => setVolumeGenerating(true)}>
            <Sparkles />
            AI 生成分卷
          </button>
        </div>
        {items.map((x, i) => (
          <div className="block" key={x.id}>
            <div className="row">
              <b>{label(i, "卷", "")}</b>
              <small>
                {x.chapters.length
                  ? `第 ${firstNumber(b, x)} 章至第 ${firstNumber(b, x) + x.chapters.length - 1} 章`
                  : "尚未划入章节"}
              </small>
              <input
                className="grow"
                id={x.id}
                aria-label="卷名"
                value={x.title}
                onChange={(e) => {
                  x.title = e.target.value;
                  update();
                }}
                placeholder="卷名"
              />
              <Assist
                field="卷名"
                task="name"
                short={80}
                book={{ ...b, volume: x.id }}
                extra={x.summary}
                value={x.title}
                change={(value) => {
                  x.title = value;
                  update();
                }}
              />
              {actions(items, x, i, commit)}
            </div>
            {text(
              x,
              "summary",
              "本卷走向",
              "本卷目标、主线走向、重要转折和卷末状态，具体章节留到规划中细化…",
              14,
            )}
            {x.legacyNotes && (
              <details>
                <summary>旧版规划笔记</summary>
                <div className="pre">{x.legacyNotes}</div>
              </details>
            )}
          </div>
        ))}
      </>
    );
  }
  function actions<T extends { title: string }>(
    items: T[],
    x: T,
    i: number,
    commit?: () => void,
  ) {
    const move = (j: number) => {
      const { v, c } = current(b);
      if (v) choose(v, c);
      items.splice(i, 1);
      items.splice(j, 0, x);
      commit?.();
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
          className="danger deleteAction"
          aria-label="删除"
          title="删除"
          onClick={() => {
            if (
              confirm(
                "确定永久删除「" +
                  (x.title || "未命名") +
                  "」及其下的全部内容？此操作无法撤销。",
              )
            ) {
              items.splice(i, 1);
              commit?.();
              update();
            }
          }}
        >
          <Trash2 />
          <span>删除</span>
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
      <FormattedText text={value || "尚未填写"} />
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
        <button
          className="icon"
          aria-label="偏好设置"
          onClick={() => settings()}
        >
          <Settings />
        </button>
      </header>
      <nav className="steps">
        {steps.map((name, i) => (
          <button
            key={name}
            aria-label={name}
            className={i === s ? "selected" : ""}
            disabled={i > limit}
            aria-current={i === s ? "step" : undefined}
            title={
              i > limit ? "请先完成" + steps[limit] + "。" + hint : undefined
            }
            onClick={() => go(i)}
          >
            <span
              className={
                i < limit &&
                (i !== 1 ||
                  (assignedVolumes(b).length > 0 &&
                    assignedVolumes(b).every(described)))
                  ? "complete"
                  : ""
              }
            >
              {i > limit ? (
                <LockKeyhole />
              ) : i < limit &&
                (i !== 1 ||
                  (assignedVolumes(b).length > 0 &&
                    assignedVolumes(b).every(described))) ? (
                <Check />
              ) : (
                i + 1
              )}
            </span>
            {name}
          </button>
        ))}
      </nav>
      <main
        className={
          "workspace" + (s === 3 ? " wide" : s === 2 ? " planWidth" : "")
        }
      >
        <header className="sectionhead">
          <h1>{titles[s]}</h1>
          <div className="row">
            {s === 3 && c && (
              <button className="outline" onClick={() => setFocus(!focus)}>
                {focus ? <Minimize2 /> : <Maximize2 />}
                {focus ? "退出专注" : "专注写作"}
              </button>
            )}
            {nextButton}
          </div>
        </header>
        {s === limit && hint && (
          <div className="gate" role="status">
            <LockKeyhole />
            <span>{hint}</span>
          </div>
        )}
        {s === 0 && (
          <>
            <div className="panel">
              <div className="row identity">
                <div className="grow">
                  <h2>{b.title}</h2>
                  <button className="link" onClick={edit}>
                    编辑书籍信息
                  </button>
                </div>
              </div>
              <GenreField
                book={b}
                label="本书类型"
                change={(value) => {
                  Object.assign(b, value);
                  update();
                }}
              />
              {text(
                b,
                "blurb",
                "作品简介",
                "写一段给读者看的简介，介绍主角、故事看点和悬念…",
                4,
              )}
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
            <Characters book={b} update={update} actions={actions} />
          </>
        )}
        {s === 1 && <div className="panel">{editVolumes()}</div>}
        {volumeGenerating && (
          <VolumeGenerator
            book={b}
            lib={lib}
            settings={() => settings(true)}
            close={() => setVolumeGenerating(false)}
            applied={update}
          />
        )}
        {s === 2 && (
          <Planning
            book={b}
            choose={choose}
            update={update}
            controls={actions}
            summary={(entry) =>
              text(
                entry,
                "summary",
                "章节大纲",
                "本章出场人物、目标、冲突与转折、结尾悬念…",
                8,
              )
            }
            lib={lib}
            settings={() => settings(true)}
          />
        )}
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
                    {x.chapters.map((z) => (
                      <button
                        key={z.id}
                        className={"leaf" + (z === c ? " active" : "")}
                        onClick={() => write(x, z)}
                      >
                        {label(indices.get(z)!, "章", z.title)}
                      </button>
                    ))}
                  </div>
                ))}
              </section>
              <section key={c.id} className="panel paper">
                <small>{label(vi, "卷", v.title)}</small>
                <div className="row between chaptertitle">
                  <b>{label(idx, "章", c.title)}</b>
                  <button className="link" onClick={() => go(2)}>
                    修改大纲
                  </button>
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
                    <Assist
                      field="章节正文"
                      task="draft"
                      value={c.body}
                      change={(value) => {
                        snapshot(c);
                        body(value);
                      }}
                    />
                  </div>
                </div>
                <WritingEditor
                  className="body"
                  defaultPreview={false}
                  aria-label="章节正文"
                  style={{ fontSize: lib.size }}
                  placeholder="写下这一章的第一句话…"
                  value={c.body}
                  onChange={(e) => body(e.target.value)}
                />
                <div className="row between">
                  <button disabled={!idx} onClick={() => jump(all[idx - 1])}>
                    <ArrowLeft />
                    上一章
                  </button>
                  {all[idx + 1] ? (
                    <button onClick={() => jump(all[idx + 1])}>
                      下一章
                      <ArrowRight />
                    </button>
                  ) : (
                    <button className="link" onClick={() => go(2)}>
                      返回规划
                    </button>
                  )}
                </div>
              </section>
              <section className="panel ref">
                <h3>写作参考</h3>
                {reference("章节大纲", c.summary, true)}
                {c.review && reference("审稿意见", c.review, true)}
                <div className="field">
                  <div className="row between">
                    <b>章节纪要</b>
                    <Assist
                      task="memo"
                      field="章节纪要"
                      value={c.memo ?? ""}
                      change={(value) => {
                        c.memo = value;
                        update();
                      }}
                    />
                  </div>
                  <WritingEditor
                    aria-label="章节纪要"
                    rows={3}
                    value={c.memo ?? ""}
                    onChange={(e) => {
                      c.memo = e.target.value;
                      update();
                    }}
                    placeholder="写完后记录人物变化与伏笔…"
                  />
                </div>
                {reference("前章纪要", all[idx - 1]?.memo)}
                {reference("本卷走向", v.summary)}
                {reference("全局写作要求", b.rules)}
                {reference("世界观", b.world)}
                {reference("故事背景", b.background)}
                {reference(
                  "角色档案",
                  b.cast.map(describeCharacter).join("\n\n"),
                )}
                {reference("前章末尾", all[idx - 1]?.body.slice(-800))}
                {reference(
                  "灵感笔记",
                  lib.notes.map((x) => x.title + "\n" + x.body).join("\n\n"),
                )}
              </section>
            </div>
          ) : (
            empty("先建立分卷，再规划章节", 1)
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
                    {x.chapters.map((z) => (
                      <section key={z.id}>
                        <h3>{label(indices.get(z)!, "章", z.title)}</h3>
                        <FormattedText
                          text={z.body || "（空章）"}
                          style={{ fontSize: lib.size }}
                        />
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
                          <button className="link" onClick={() => write(x, z)}>
                            修改本章
                            <PenLine />
                          </button>
                        </div>
                      </section>
                    ))}
                  </section>
                ))}
              </div>
            )}
          </>
        )}
        {s < 2 && (
          <footer>
            {s === limit && <small>{hint}</small>}
            {nextButton}
          </footer>
        )}
      </main>
      {versions && c && (
        <Dialog title="章节版本" close={() => showVersions(false)}>
          <p className="muted">
            保留最近 10 份正文。应用 AI
            生成内容和恢复旧稿前，会自动保存当前正文。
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
    </div>
  );
}
