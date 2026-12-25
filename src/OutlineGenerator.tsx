import { useEffect, useRef, useState } from "react";
import { Settings, Sparkles } from "lucide-react";
import { Dialog } from "./Dialog";
import {
  firstNumber,
  chars,
  label,
  type Book,
  type Chapter,
  type Library,
  type Volume,
} from "./model";
import { completion, config, sessionKeys, parseBatch } from "./writing";
import {
  outlineRequest,
  inspectRange,
  batchSize,
  applyOutlines,
  type Outline,
  type Range,
} from "./outlines";

type Props = {
  lib: Library;
  book: Book;
  volume: Volume;
  applied: (entry: Chapter) => void;
  settings: () => void;
  close: () => void;
};
export function OutlineGenerator({
  lib,
  book,
  volume: v,
  applied,
  settings,
  close,
}: Props) {
  const blank = v.chapters.findIndex(
    (x) => !x.title.trim() && !x.summary.trim(),
  );
  const initial =
    firstNumber(book, v) + (blank < 0 ? v.chapters.length : blank);
  const [range, setRange] = useState<Range>({
    start: initial,
    end: blank < 0 ? initial + 2 : initial,
    length: 200,
  });
  const [prompt, setPrompt] = useState(""),
    [error, report] = useState(""),
    [busy, wait] = useState(false);
  const [drafts, setDrafts] = useState<Outline[]>([]);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const {
    first,
    count,
    gap,
    overlap,
    shifts,
    error: invalid,
  } = inspectRange(book, v, range);
  const complete = drafts.length === count && !invalid;
  const cfg = config(lib);
  const { profile, skill, source, messages, references } = outlineRequest(
    cfg,
    book,
    v,
    range,
    complete ? [] : drafts,
    prompt,
  );
  const batches = Math.ceil(count / batchSize(range.length));
  function dismiss() {
    if (
      (busy || drafts.length) &&
      !confirm("关闭后会放弃未采纳的大纲，确定关闭？")
    )
      return;
    controller.current?.abort();
    close();
  }
  function input(key: keyof Range, name: string) {
    return (
      <input
        type="number"
        required
        aria-label={name}
        inputMode="numeric"
        min={key === "length" ? 1 : first}
        step={1}
        disabled={busy || !!drafts.length}
        value={range[key] || ""}
        onChange={(e) => {
          setRange({ ...range, [key]: Number(e.target.value) });
          report("");
        }}
      />
    );
  }
  async function generate() {
    if (invalid || busy) return;
    const ctrl = (controller.current = new AbortController());
    wait(true);
    report("");
    let ready = drafts;
    try {
      while (ready.length < count) {
        const request = outlineRequest(cfg, book, v, range, ready, prompt);
        const text = await completion(
          profile,
          sessionKeys.get(profile.id) ?? "",
          request.messages,
          AbortSignal.any([ctrl.signal, AbortSignal.timeout(120000)]),
        );
        if (ctrl.signal.aborted) return;
        const result = parseBatch(text, request.start, request.end);
        ready = [...ready, ...result];
        setDrafts(ready);
      }
    } catch (e) {
      report(
        ctrl.signal.aborted
          ? "已停止生成。"
          : e instanceof TypeError
            ? "无法连接模型，请检查网络和接口设置。"
            : (e as Error).message,
      );
    } finally {
      wait(false);
    }
  }
  function accept() {
    if (!complete || busy) return;
    if (
      overlap &&
      !confirm(
        "将更新 " +
          overlap +
          " 个已有章节的章名与大纲，正文和历史版本会保留。确定采纳？",
      )
    )
      return;
    try {
      const chapter = applyOutlines(book, v, range, drafts);
      close();
      applied(chapter);
    } catch (e) {
      report((e as Error).message);
    }
  }
  return (
    <Dialog title="AI 生成大纲" close={dismiss}>
      <div className="assistant generator">
        <div className="direction">
          <b>{label(book.volumes.indexOf(v), "卷", v.title)}</b>
          <div className="pre">{v.summary}</div>
        </div>
        <div className="rangeFields">
          <b>生成章节范围</b>
          <div>
            第{input("start", "起始章号")}章<span>至</span>第
            {input("end", "结束章号")}章
          </div>
          <div>每章大纲约{input("length", "每章大纲字数")}字</div>
        </div>
        <small>
          全书连续编号，本卷从第 {first} 章开始，已有 {v.chapters.length} 章。
        </small>
        {invalid ? (
          <p className="danger" role="alert">
            {invalid}
          </p>
        ) : (
          <>
            {gap > 0 && (
              <p className="warning">
                将为跳过的 {gap} 章留出空白大纲，补齐后才能进入正文。
              </p>
            )}
            {overlap > 0 && (
              <p className="warning">
                范围包含 {overlap}{" "}
                个已有章节，采纳前会再次确认。正文、纪要和历史版本将保留。
              </p>
            )}
            {shifts && (
              <p className="warning">
                本卷新增章节后，后续卷的章号会自动顺延。
              </p>
            )}
          </>
        )}
        {!complete && (
          <>
            <label>
              补充要求（选填）
              <textarea
                rows={2}
                disabled={busy}
                value={prompt}
                placeholder="例如，每章留一个悬念，先铺垫再揭晓。"
                onChange={(e) => setPrompt(e.target.value)}
              />
            </label>
            <div className="row between">
              <small>
                规划模型 · {profile.model || "未配置"}　/　{source}模板　/　
                {skill?.name || "未绑定 Skill"}
              </small>
              <button
                className="icon"
                aria-label="设置助手"
                disabled={busy}
                onClick={settings}
              >
                <Settings />
              </button>
            </div>
            {!invalid && references && (
              <div className="aiSources">
                <b>本次参考</b>
                {references}
              </div>
            )}
            {!invalid && (
              <details>
                <summary>
                  预览{batches > 1 ? "下一批" : ""}提示词与书稿资料
                </summary>
                <div className="pre">
                  {messages.map((x) => x.content).join("\n\n")}
                </div>
              </details>
            )}
            {!invalid && profile.endpoint && (
              <small>
                共 {count} 章，预计分 {batches} 次请求 {profile.endpoint}
                ，可能产生费用。后续批次会参考前一批大纲。
              </small>
            )}
          </>
        )}
        {drafts.length > 0 && (
          <div>
            <div className="row between">
              <b>
                大纲预览 · {drafts.length} / {count} 章
              </b>
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  if (confirm("放弃本次生成的草案并重新设置？")) {
                    setDrafts([]);
                    report("");
                  }
                }}
              >
                重新设置
              </button>
            </div>
            {drafts.map((x, i) => {
              const number = range.start + i,
                existing = v.chapters[number - first];
              function edit(change: Partial<Outline>) {
                setDrafts(
                  drafts.map((d, j) => (i === j ? { ...d, ...change } : d)),
                );
              }
              return (
                <div key={number} className="block">
                  <div className="row between">
                    <b>
                      第 {number} 章 · {existing ? "更新" : "新增"}
                    </b>
                    <small>{chars(x.summary)} 字</small>
                  </div>
                  {existing && (existing.title || existing.summary) && (
                    <details>
                      <summary>查看原大纲</summary>
                      <div className="pre">
                        {existing.title}
                        {"\n"}
                        {existing.summary}
                      </div>
                    </details>
                  )}
                  <input
                    aria-label={"第" + number + "章章节名"}
                    value={x.title}
                    disabled={busy}
                    onChange={(e) => edit({ title: e.target.value })}
                  />
                  <textarea
                    aria-label={"第" + number + "章大纲"}
                    rows={4}
                    disabled={busy}
                    value={x.summary}
                    onChange={(e) => edit({ summary: e.target.value })}
                  />
                </div>
              );
            })}
          </div>
        )}
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
        <footer className="wrap">
          {busy ? (
            <>
              <small>
                正在生成 · {drafts.length} / {count} 章
              </small>
              <button onClick={() => controller.current?.abort()}>
                停止生成
              </button>
            </>
          ) : (
            <>
              <button onClick={dismiss}>取消</button>
              {complete ? (
                <button className="primary" onClick={accept}>
                  采纳 {count} 章大纲
                </button>
              ) : !profile.model || !profile.endpoint ? (
                <button className="primary" onClick={settings}>
                  配置模型
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={!!invalid}
                  onClick={generate}
                >
                  <Sparkles />
                  {drafts.length ? "继续生成" : "开始生成"}
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
