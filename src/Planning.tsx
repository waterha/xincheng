import { useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Files,
  Plus,
} from "lucide-react";
import {
  type Book,
  type Volume,
  type Arc,
  type Chapter,
  chapter,
  chapters,
  arcPlanned,
  arc,
  current,
  label,
  described,
  planned,
} from "./model";

import { Assist } from "./Assistant";
import { parseBatch } from "./writing";
type Props = {
  book: Book;
  choose: (v: Volume, a?: Arc, c?: Chapter) => void;
  update: () => void;
  controls: <T extends Arc | Chapter>(
    list: T[],
    a: T,
    index: number,
  ) => ReactNode;
  summary: (a: Arc | Chapter) => ReactNode;
};

export function Planning({ book, choose, update, controls, summary }: Props) {
  const { v, a, c } = current(book);
  const numbers = new Map(chapters(book).map((x, i) => [x, i]));
  function addChapters(list: Chapter[]) {
    a.chapters.push(...list);
    select(v, a, list[0]);
    update();
    requestAnimationFrame(() => document.getElementById(list[0].id)?.focus());
  }
  const volumes = book.volumes;
  const vi = volumes.indexOf(v),
    ai = v.arcs.indexOf(a);
  const [closed, setClosed] = useState<string[]>([]);
  function select(x: Volume, y?: Arc, z?: Chapter) {
    setClosed((ids) => ids.filter((id) => id !== x.id));
    const selected =
      y ?? x.arcs.find((entry) => !arcPlanned(entry)) ?? x.arcs[0];
    choose(
      x,
      selected,
      z ?? selected?.chapters.find((entry) => !described(entry)),
    );
  }
  function add() {
    const next = arc();
    v.arcs.push(next);
    select(v, next);
    update();
    requestAnimationFrame(() => document.getElementById(next.id)?.focus());
  }
  return (
    <div className="planning">
      <nav aria-label="卷篇章目录" className="panel directory">
        <header>
          <h3>
            <Files />
            卷篇章目录
          </h3>
          <small>
            已规划 {volumes.filter(planned).length} / {volumes.length} 卷
          </small>
        </header>
        {volumes.map((x, i) => {
          const hidden = closed.includes(x.id);
          return (
            <div key={x.id} className="volumeGroup">
              <div className={"volumeRow" + (x === v ? " current" : "")}>
                <button
                  className="icon"
                  aria-label={(hidden ? "展开" : "收起") + label(i, "卷", "")}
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
                  <strong>{label(i, "卷", x.title)}</strong>
                  <small>{x.arcs.length} 篇</small>
                </button>
              </div>
              {!hidden && (
                <div className="arcList">
                  {x.arcs.length === 0 && (
                    <button className="chapterLink" onClick={() => select(x)}>
                      <small>待添加篇目</small>
                    </button>
                  )}
                  {x.arcs.map((y, j) => (
                    <div key={y.id}>
                      <button
                        className={"chapterLink" + (a === y ? " active" : "")}
                        aria-current={a === y ? "true" : undefined}
                        onClick={() => select(x, y)}
                      >
                        <span>{label(j, "篇", y.title || "未命名")}</span>
                        {arcPlanned(y) ? (
                          <Check aria-label="已规划" />
                        ) : (
                          <small>待补充</small>
                        )}
                      </button>
                      <div className="chapterList">
                        {y.chapters.map((z) => (
                          <button
                            key={z.id}
                            className={
                              "chapterLink" + (c === z ? " active" : "")
                            }
                            onClick={() => select(x, y, z)}
                          >
                            <span>
                              {label(
                                numbers.get(z)!,
                                "章",
                                z.title || "未命名",
                              )}
                            </span>
                            {described(z) ? <Check /> : <small>待补充</small>}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
      <div className="planEditor">
        <section className="panel">
          <header>
            <h2>{label(vi, "卷", v.title)}</h2>
            <button className="outline" onClick={add}>
              <Plus />
              新建篇目
            </button>
          </header>
          <div className="direction">
            <b>本卷走向</b>
            <div className="pre">{v.summary}</div>
          </div>
          {a ? (
            <div key={a.id} className="arcEditor">
              <div className="row">
                <b>{label(ai, "篇", "")}</b>
                <input
                  className="grow"
                  id={a.id}
                  aria-label="篇名"
                  placeholder="篇名"
                  value={a.title}
                  onChange={(e) => {
                    a.title = e.target.value;
                    update();
                  }}
                />
                <Assist
                  task="name"
                  field="篇名"
                  short={80}
                  value={a.title}
                  change={(value) => {
                    a.title = value;
                    update();
                  }}
                />
                {controls(v.arcs, a, ai)}
              </div>
              {summary(a)}
              <div className="row between wrap chapterTools">
                <b>本篇章节 · {a.chapters.length}</b>
                <div className="row wrap">
                  <Assist
                    task="batch"
                    field="批量规划章节"
                    caption="AI 拆章"
                    value=""
                    change={(raw) =>
                      addChapters(
                        parseBatch(raw).map((x) => ({
                          ...chapter(x.title),
                          summary: x.summary,
                        })),
                      )
                    }
                  />
                  <button
                    className="outline"
                    onClick={() => addChapters([chapter()])}
                  >
                    <Plus />
                    新建章节
                  </button>
                </div>
              </div>
              {c ? (
                <div key={c.id}>
                  <div className="row">
                    <b>{label(numbers.get(c)!, "章", "")}</b>
                    <input
                      id={c.id}
                      aria-label="章节标题"
                      placeholder="章节标题"
                      className="grow"
                      value={c.title}
                      onChange={(e) => {
                        c.title = e.target.value;
                        update();
                      }}
                    />
                    <Assist
                      task="name"
                      field="章节标题"
                      short={100}
                      value={c.title}
                      change={(value) => {
                        c.title = value;
                        update();
                      }}
                    />
                    {controls(a.chapters, c, a.chapters.indexOf(c))}
                  </div>
                  {summary(c)}
                  {a.chapters.length > 1 && (
                    <div className="row between">
                      <button
                        disabled={a.chapters[0] === c}
                        onClick={() =>
                          select(v, a, a.chapters[a.chapters.indexOf(c) - 1])
                        }
                      >
                        <ArrowLeft />
                        上一章
                      </button>
                      <small>
                        本篇第 {a.chapters.indexOf(c) + 1} / {a.chapters.length}{" "}
                        章
                      </small>
                      <button
                        disabled={a.chapters.at(-1) === c}
                        onClick={() =>
                          select(v, a, a.chapters[a.chapters.indexOf(c) + 1])
                        }
                      >
                        下一章
                        <ArrowRight />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="muted">
                  新建章节，或让 AI 将本篇拆成多章。填好每章大纲后即可开始写作。
                </p>
              )}
            </div>
          ) : (
            <div className="empty">
              <Files />
              本卷还没有篇目，点击「新建篇目」开始规划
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
              第 {vi + 1} 卷，共 {volumes.length} 卷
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
    </div>
  );
}
