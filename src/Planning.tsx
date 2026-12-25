import { useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Files,
  Plus,
  Sparkles,
} from "lucide-react";
import {
  type Book,
  type Library,
  type Volume,
  type Chapter,
  chapter,
  chapters,
  current,
  label,
  described,
  planned,
  unassignedVolume,
  volumeLabel,
} from "./model";
import { Assist } from "./Assistant";
import { OutlineGenerator } from "./OutlineGenerator";
import { CharacterSync } from "./CharacterSync";
import { assignedVolumes } from "./volumes";

type Props = {
  book: Book;
  lib: Library;
  settings: () => void;
  choose: (v: Volume, c?: Chapter) => void;
  update: () => void;
  controls: (list: Chapter[], c: Chapter, index: number) => ReactNode;
  summary: (c: Chapter) => ReactNode;
};
export function Planning({
  book,
  lib,
  settings,
  choose,
  update,
  controls,
  summary,
}: Props) {
  const { v, c } = current(book);
  const volumes = book.volumes;
  const vi = volumes.indexOf(v),
    index = v?.chapters.indexOf(c) ?? -1;
  const numbers = new Map(chapters(book).map((x, i) => [x, i]));
  const [closed, setClosed] = useState<string[]>([]);
  const [generating, generate] = useState(false);
  const [syncing, sync] = useState(false);
  function addUnassigned() {
    const group = unassignedVolume(book);
    const entry = chapter();
    group.chapters.push(entry);
    choose(group, entry);
    update();
  }
  if (!v)
    return (
      <section className="panel empty">
        <Files />
        <h3>先规划章节，之后再划分卷</h3>
        <button className="primary" onClick={addUnassigned}>
          <Plus />
          新建章节大纲
        </button>
      </section>
    );
  function select(x: Volume, z?: Chapter) {
    setClosed((ids) => ids.filter((id) => id !== x.id));
    choose(x, z ?? x.chapters.find((entry) => !described(entry)));
  }
  function edit(entry: Chapter) {
    select(v, entry);
    update();
    requestAnimationFrame(() => document.getElementById(entry.id)?.focus());
  }
  function add() {
    const entry = chapter();
    v.chapters.push(entry);
    edit(entry);
  }
  return (
    <div className="planning">
      <nav aria-label="章节目录" className="panel directory">
        <header>
          <h3>
            <Files />
            章节目录
          </h3>
          <small>
            已规划 {chapters(book).filter(described).length} /{" "}
            {chapters(book).length} 章
          </small>
        </header>
        <button className="outline" onClick={addUnassigned}>
          <Plus />
          新增待分卷章节
        </button>
        {volumes.map((x, i) => {
          const hidden = closed.includes(x.id);
          return (
            <div key={x.id} className="volumeGroup">
              <div className={"volumeRow" + (x === v ? " current" : "")}>
                <button
                  className="icon"
                  aria-label={(hidden ? "展开" : "收起") + volumeLabel(book, x)}
                  aria-expanded={!hidden}
                  onClick={() =>
                    setClosed(
                      hidden
                        ? closed.filter((id) => id !== x.id)
                        : [...closed, x.id],
                    )
                  }
                >
                  <ChevronDown />
                </button>
                <button className="chapterLink" onClick={() => select(x)}>
                  <strong>{volumeLabel(book, x)}</strong>
                  <small>{x.chapters.length} 章</small>
                </button>
              </div>
              {!hidden && (
                <div className="outlineList">
                  {x.chapters.length === 0 && (
                    <button className="chapterLink" onClick={() => select(x)}>
                      <small>待添加章节大纲</small>
                    </button>
                  )}
                  {x.chapters.map((z) => (
                    <button
                      key={z.id}
                      className={"chapterLink" + (c === z ? " active" : "")}
                      aria-current={c === z ? "true" : undefined}
                      onClick={() => select(x, z)}
                    >
                      <span>
                        {label(numbers.get(z)!, "章", z.title || "未命名")}
                      </span>
                      {described(z) ? (
                        <Check aria-label="已规划" />
                      ) : (
                        <small>待补充</small>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
      <div className="planEditor">
        <section className="panel">
          <header className="wrap">
            <h2>{volumeLabel(book, v)}</h2>
            <div className="row wrap">
              {assignedVolumes(book).length > 1 && (
                <button className="outline" onClick={() => sync(true)}>
                  <Sparkles />
                  同步重复角色
                </button>
              )}
              <button className="outline" onClick={add}>
                <Plus />
                新建章节
              </button>
              <button className="primary" onClick={() => generate(true)}>
                <Sparkles />
                AI 生成大纲
              </button>
            </div>
          </header>
          <div className="direction">
            <b>{v.unassigned ? "先规划，后分卷" : "本卷走向"}</b>
            <div className="pre">
              {v.unassigned
                ? "可先填写或生成章节大纲，之后到大纲页按章节范围划分卷。"
                : v.summary || "尚未填写，可先规划章节，之后补充本卷走向。"}
            </div>
            {v.legacyNotes && (
              <details>
                <summary>旧版规划笔记</summary>
                <div className="pre">{v.legacyNotes}</div>
              </details>
            )}
          </div>
          {c ? (
            <div key={c.id} className="outlineEditor">
              <div className="row">
                <b>{label(numbers.get(c)!, "章", "")}</b>
                <input
                  className="grow"
                  id={c.id}
                  aria-label="章节名"
                  value={c.title}
                  placeholder="章节名"
                  onChange={(e) => {
                    c.title = e.target.value;
                    update();
                  }}
                />
                <Assist
                  task="name"
                  field="章节名"
                  short={100}
                  value={c.title}
                  change={(value) => {
                    c.title = value;
                    update();
                  }}
                />
                {controls(v.chapters, c, index)}
              </div>
              {summary(c)}
              <div className="row between">
                <button
                  disabled={index === 0}
                  onClick={() => select(v, v.chapters[index - 1])}
                >
                  <ArrowLeft />
                  上一章
                </button>
                <small>
                  本卷第 {index + 1} / {v.chapters.length} 章
                </small>
                <button
                  disabled={index === v.chapters.length - 1}
                  onClick={() => select(v, v.chapters[index + 1])}
                >
                  下一章
                  <ArrowRight />
                </button>
              </div>
            </div>
          ) : (
            <div className="empty">
              <Files />
              本卷还没有章节大纲。新建章节，或按章号范围让 AI 生成。
            </div>
          )}
        </section>
        {volumes.length > 1 && (
          <div className="row between">
            <button disabled={vi === 0} onClick={() => select(volumes[vi - 1])}>
              <ArrowLeft />
              上一卷
            </button>
            <small>
              {volumeLabel(book, v)} · 共 {assignedVolumes(book).length} 卷
            </small>
            <button
              disabled={vi === volumes.length - 1}
              onClick={() => select(volumes[vi + 1])}
            >
              下一卷
              <ArrowRight />
            </button>
          </div>
        )}
      </div>
      {generating && (
        <OutlineGenerator
          lib={lib}
          book={book}
          volume={v}
          settings={settings}
          close={() => generate(false)}
          applied={() => update()}
        />
      )}
      {syncing && (
        <CharacterSync
          book={book}
          lib={lib}
          settings={settings}
          close={() => sync(false)}
          update={update}
        />
      )}
    </div>
  );
}
