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
  arc,
  current,
  label,
  described,
  planned,
} from "./model";

type Props = {
  book: Book;
  choose: (v: Volume, a?: Arc) => void;
  update: () => void;
  controls: (list: Arc[], a: Arc, index: number) => ReactNode;
  summary: (a: Arc) => ReactNode;
};

export function Planning({ book, choose, update, controls, summary }: Props) {
  const { v, a } = current(book);
  const volumes = book.volumes;
  const vi = volumes.indexOf(v),
    ai = v.arcs.indexOf(a);
  const [closed, setClosed] = useState<string[]>([]);
  function select(x: Volume, y?: Arc) {
    setClosed((ids) => ids.filter((id) => id !== x.id));
    choose(x, y ?? x.arcs.find((entry) => !described(entry)) ?? x.arcs[0]);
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
      <nav aria-label="卷篇目录" className="panel directory">
        <header>
          <h3>
            <Files />
            卷篇目录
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
                    <button
                      key={y.id}
                      className={"chapterLink" + (a === y ? " active" : "")}
                      aria-current={a === y ? "true" : undefined}
                      onClick={() => select(x, y)}
                    >
                      <span>{label(j, "篇", y.title || "未命名")}</span>
                      {described(y) ? (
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
                {controls(v.arcs, a, ai)}
              </div>
              {summary(a)}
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
