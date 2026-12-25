import { useEffect, useRef, useState } from "react";
import { Settings, Sparkles } from "lucide-react";
import { Dialog } from "./Dialog";
import { chars, type Book, type Library } from "./model";
import {
  completion,
  compose,
  config,
  parseVolumeBatch,
  sessionKeys,
} from "./writing";

type Draft = { title: string; summary: string };

export function VolumeGenerator({
  book,
  lib,
  settings,
  close,
  applied,
}: {
  book: Book;
  lib: Library;
  settings: () => void;
  close: () => void;
  applied: (drafts: Draft[]) => void;
}) {
  const [count, setCount] = useState(3);
  const [length, setLength] = useState(1500);
  const [prompt, setPrompt] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, report] = useState("");
  const [busy, wait] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const cfg = config(lib);
  const request = compose(
    cfg,
    {
      book,
      task: "volumeBatch",
      field: "分卷大纲",
      value: "",
      count,
      extra:
        "生成 " +
        count +
        " 卷，每卷分卷大纲约 " +
        length +
        " 字。已有分卷只作为参考，不要重复已有卷名。",
    },
    prompt,
  );
  const valid =
    Number.isInteger(count) &&
    count > 0 &&
    Number.isInteger(length) &&
    length >= 1000;
  function dismiss() {
    if (
      (busy || drafts.length) &&
      !confirm("关闭后会放弃未采纳的分卷大纲，确定关闭？")
    )
      return;
    controller.current?.abort();
    close();
  }
  async function generate() {
    if (!valid || busy) return;
    wait(true);
    report("");
    const ctrl = (controller.current = new AbortController());
    try {
      const raw = await completion(
        request.profile,
        sessionKeys.get(request.profile.id) ?? "",
        request.messages,
        AbortSignal.any([ctrl.signal, AbortSignal.timeout(120000)]),
      );
      if (ctrl.signal.aborted) return;
      setDrafts(parseVolumeBatch(raw, count, length));
    } catch (e) {
      report(ctrl.signal.aborted ? "已停止生成。" : (e as Error).message);
    } finally {
      wait(false);
    }
  }
  function accept() {
    if (
      drafts.length !== count ||
      drafts.some((x) => chars(x.summary) < length)
    ) {
      report("请补全每卷大纲，并确保每卷不少于 " + length + " 字。");
      return;
    }
    applied(drafts);
    close();
  }
  return (
    <Dialog title="AI 生成分卷大纲" close={dismiss}>
      <div className="assistant generator">
        <div className="rangeFields volumeFields">
          <b>生成参数</b>
          <label>
            生成卷数
            <input
              type="number"
              min={1}
              max={20}
              step={1}
              value={count}
              disabled={busy || !!drafts.length}
              onChange={(e) => setCount(Number(e.target.value))}
            />
          </label>
          <label>
            每卷大纲约字数
            <input
              type="number"
              min={1000}
              step={100}
              value={length}
              disabled={busy || !!drafts.length}
              onChange={(e) => setLength(Number(e.target.value))}
            />
          </label>
        </div>
        {!valid && (
          <p className="danger" role="alert">
            卷数必须为正整数，每卷大纲字数不能低于 1000。
          </p>
        )}
        <label>
          补充要求（选填）
          <textarea
            rows={2}
            disabled={busy}
            value={prompt}
            placeholder="例如，前期埋下身世线索，第三卷集中揭晓。"
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>
        <div className="row between">
          <small>
            规划模型 · {request.profile.model || "未配置"} / {request.source}
            模板 / {request.skill?.name || "未绑定 Skill"}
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
        {request.references && (
          <div className="aiSources">
            <b>本次参考</b>
            {request.references}
          </div>
        )}
        {drafts.map((draft, index) => (
          <div className="block volumeDraft" key={index}>
            <div className="row between">
              <b>第 {index + 1} 卷</b>
              <small>{chars(draft.summary)} 字</small>
            </div>
            <input
              aria-label={`第${index + 1}卷名`}
              value={draft.title}
              disabled={busy}
              onChange={(e) =>
                setDrafts(
                  drafts.map((x, i) =>
                    i === index ? { ...x, title: e.target.value } : x,
                  ),
                )
              }
            />
            <textarea
              aria-label={`第${index + 1}卷大纲`}
              rows={8}
              value={draft.summary}
              disabled={busy}
              onChange={(e) =>
                setDrafts(
                  drafts.map((x, i) =>
                    i === index ? { ...x, summary: e.target.value } : x,
                  ),
                )
              }
            />
          </div>
        ))}
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
        <footer>
          {busy ? (
            <button onClick={() => controller.current?.abort()}>
              停止生成
            </button>
          ) : (
            <>
              <button onClick={dismiss}>取消</button>
              {drafts.length === count ? (
                <button className="primary" onClick={accept}>
                  采纳 {count} 卷大纲
                </button>
              ) : !request.profile.endpoint || !request.profile.model ? (
                <button className="primary" onClick={settings}>
                  配置模型
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={!valid}
                  onClick={generate}
                >
                  <Sparkles />
                  开始生成
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
