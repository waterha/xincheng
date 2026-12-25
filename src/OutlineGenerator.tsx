import { useState } from "react";
import { Settings, Sparkles } from "lucide-react";
import { Dialog } from "./Dialog";
import {
  firstNumber,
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
import { useGenerationQueue } from "./GenerationQueue";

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
  const queue = useGenerationQueue();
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
  const [prompt, setPrompt] = useState("");
  const {
    first,
    count,
    gap,
    overlap,
    shifts,
    error: invalid,
  } = inspectRange(book, v, range);
  const { profile, skill, source, messages, references } = outlineRequest(
    config(lib),
    book,
    v,
    range,
    [],
    prompt,
  );
  const batches = Math.ceil(count / batchSize(range.length));
  function input(key: keyof Range, name: string) {
    return (
      <input
        type="number"
        aria-label={name}
        min={key === "length" ? 1 : first}
        step={1}
        value={range[key] || ""}
        onChange={(e) => setRange({ ...range, [key]: Number(e.target.value) })}
      />
    );
  }
  function generate() {
    if (invalid) return;
    const offset = range.start - first;
    queue.add({
      title: `${book.title} · ${label(book.volumes.indexOf(v), "卷", v.title)}`,
      field: `第 ${range.start} 章至第 ${range.end} 章大纲`,
      bookId: book.id,
      available: () => book.volumes.includes(v),
      run: async (signal, progress, commit) => {
        const start = firstNumber(book, v) + offset;
        const liveRange = { ...range, start, end: start + count - 1 };
        let ready: Outline[] = [];
        while (ready.length < count) {
          signal.throwIfAborted();
          const resolved = outlineRequest(
            config(lib),
            book,
            v,
            liveRange,
            ready,
            prompt,
          );
          progress(`章节大纲 ${ready.length} / ${count} 章`);
          const raw = await completion(
            resolved.profile,
            sessionKeys.get(resolved.profile.id) ?? "",
            resolved.messages,
            AbortSignal.any([signal, AbortSignal.timeout(120000)]),
          );
          ready = [...ready, ...parseBatch(raw, resolved.start, resolved.end)];
        }
        commit(() => {
          const currentStart = firstNumber(book, v) + offset;
          const entry = applyOutlines(
            book,
            v,
            { ...range, start: currentStart, end: currentStart + count - 1 },
            ready,
          );
          applied(entry);
        });
      },
    });
    close();
  }
  return (
    <Dialog title="AI 生成大纲" close={close}>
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
              <small>
                将更新 {overlap}{" "}
                个已有章节的章名与大纲，保留正文、纪要和历史版本。
              </small>
            )}
            {shifts && <small>本卷新增章节后，后续卷的章号会自动顺延。</small>}
          </>
        )}
        <label>
          补充要求（选填）
          <textarea
            rows={2}
            value={prompt}
            placeholder="例如，每章留一个悬念，先铺垫再揭晓。"
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>
        <div className="row between">
          <small>
            规划模型 · {profile.model || "未配置"} / {source}模板 /{" "}
            {skill?.name || "未绑定 Skill"}
          </small>
          <button className="icon" aria-label="设置助手" onClick={settings}>
            <Settings />
          </button>
        </div>
        {references && (
          <div className="aiSources">
            <b>本次参考</b>
            {references}
          </div>
        )}
        {!invalid && (
          <details>
            <summary>预览首批提示词与书稿资料</summary>
            <div className="pre">
              {messages.map((x) => x.content).join("\n\n")}
            </div>
          </details>
        )}
        {!invalid && (
          <small>
            共 {count} 章，分 {batches} 次生成，完成后自动写入。
          </small>
        )}
        <footer>
          <button onClick={close}>取消</button>
          {!profile.model || !profile.endpoint ? (
            <button className="primary" onClick={settings}>
              配置模型
            </button>
          ) : (
            <button className="primary" disabled={!!invalid} onClick={generate}>
              <Sparkles />
              开始生成
            </button>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
