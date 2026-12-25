import { createContext, useContext, useState, useEffect, useRef } from "react";
import { Sparkles, Settings } from "lucide-react";
import { type Library, type Book } from "./model";
import {
  config,
  compose,
  completion,
  parseBatch,
  sessionKeys,
  stages,
  tasks,
  type Task,
  type Target,
} from "./writing";
import { Dialog } from "./Dialog";

export type Request = Target & { change: (s: string) => void };
export const AskAI = createContext<(request: Request) => void>(() => {});
export function Assist({
  task,
  field,
  value,
  change,
  short,
  book,
  extra,
  caption,
}: {
  task: Task;
  field: string;
  value: string;
  change: (s: string) => void;
  short?: number;
  book?: Book;
  extra?: string;
  caption?: string;
}) {
  const ask = useContext(AskAI);
  return (
    <button
      type="button"
      className={"ai" + (short ? " compactAI" : "")}
      title={"AI 辅助 · " + field}
      aria-label={"AI 辅助 · " + field}
      onClick={() => ask({ task, field, value, change, short, book, extra })}
    >
      <Sparkles />
      {caption ?? (!short ? "AI 辅助" : null)}
    </button>
  );
}
export function Assistant({
  lib,
  req,
  close,
  settings,
}: {
  lib: Library;
  req: Request;
  close: () => void;
  settings: () => void;
}) {
  const [prompt, setPrompt] = useState(""),
    [out, setOut] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [task, setTask] = useState(req.task);
  const [drafts, setDrafts] = useState<ReturnType<typeof parseBatch>>([]);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const { profile, skill, source, messages, stage } = compose(
    config(lib),
    { ...req, task },
    prompt,
  );
  const batch = task === "batch",
    review = task === "review";
  async function generate() {
    setBusy(true);
    setError("");
    const ctrl = (controller.current = new AbortController());
    const timeout = setTimeout(() => ctrl.abort(), 90000);
    try {
      const response = await completion(
        profile,
        sessionKeys.get(profile.id) ?? "",
        messages,
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;
      if (batch) {
        const result = parseBatch(response);
        setDrafts(result);
        setOut(response);
      } else setOut(response);
    } catch (e) {
      setError(
        ctrl.signal.aborted
          ? "生成已停止或超时"
          : e instanceof TypeError
            ? "无法连接，请检查网络和跨域设置。"
            : (e as Error).message,
      );
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  }
  function accept(append = false) {
    const result = batch ? JSON.stringify(drafts) : out.trim();
    if (batch) {
      try {
        parseBatch(result);
      } catch (e) {
        setError((e as Error).message);
        return;
      }
    }
    if (req.short && (result.length > req.short || /[\r\n]/.test(result))) {
      setError("请将建议编辑为一行，最多 " + req.short + " 个字符。");
      return;
    }
    if (!append && !batch && req.value && !confirm("用建议稿替换当前字段？"))
      return;
    req.change(
      append ? [req.value, result].filter(Boolean).join("\n") : result,
    );
    close();
  }
  return (
    <Dialog title={"AI 辅助 · " + req.field} close={close}>
      <div className="assistant">
        {req.task === "draft" && (
          <div className="segmented">
            {(["draft", "review", "revise"] as const).map((k) => (
              <button
                key={k}
                disabled={busy || (k !== "draft" && !req.value.trim())}
                className={k === task ? "active" : ""}
                onClick={() => {
                  if (k !== task) {
                    setTask(k);
                    setOut("");
                    setError("");
                  }
                }}
              >
                {stages[tasks[k][1]]}
              </button>
            ))}
          </div>
        )}
        <div className="row between">
          <b>
            {stages[stage]} · {profile.model || "未配置模型"}
          </b>
          <button
            className="icon"
            disabled={busy}
            aria-label="设置助手"
            onClick={settings}
          >
            <Settings />
          </button>
        </div>
        <small>
          {tasks[task][0]} · {source}模板　/　Skill · {skill?.name || "未绑定"}
        </small>
        <label>
          创作指令
          <textarea
            rows={3}
            value={prompt}
            disabled={busy}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              batch
                ? "例如，拆成 5 章，每章安排一次转折。默认生成 3 章。"
                : "可补充要求，留空则按模板生成"
            }
          />
        </label>
        <details>
          <summary>预览本次提示词与书稿资料</summary>
          <div className="pre">
            {messages.map((x) => x.content).join("\n\n")}
          </div>
        </details>
        {profile.endpoint && profile.model ? (
          <p className="muted">
            点击生成会将预览内容发送到 {profile.endpoint}，可能产生费用。
          </p>
        ) : (
          <p>请先配置此阶段使用的模型服务。</p>
        )}
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
        {out &&
          (batch ? (
            <div>
              <b>待追加 · {drafts.length} 章</b>
              {drafts.map((entry, index) => {
                function edit(patch: Partial<typeof entry>) {
                  setDrafts(
                    drafts.map((x) =>
                      x === entry ? { ...entry, ...patch } : x,
                    ),
                  );
                }
                return (
                  <div key={index} className="block">
                    <div className="row">
                      <input
                        aria-label={"草案标题 " + (index + 1)}
                        value={entry.title}
                        onChange={(e) => edit({ title: e.target.value })}
                      />
                      <button
                        className="danger"
                        style={{ flexShrink: 0 }}
                        disabled={drafts.length === 1}
                        onClick={() =>
                          setDrafts(drafts.filter((x) => x !== entry))
                        }
                      >
                        移除
                      </button>
                    </div>
                    <textarea
                      style={{ marginTop: 10 }}
                      rows={4}
                      aria-label={"草案大纲 " + (index + 1)}
                      value={entry.summary}
                      onChange={(e) => edit({ summary: e.target.value })}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <label>
              {review ? "审稿意见" : "建议稿"}
              <textarea
                rows={8}
                value={out}
                onChange={(e) => setOut(e.target.value)}
              />
            </label>
          ))}
        <footer className="wrap">
          {busy ? (
            <button onClick={() => controller.current?.abort()}>
              停止生成
            </button>
          ) : !profile.endpoint || !profile.model ? (
            <button className="primary" onClick={settings}>
              配置助手
            </button>
          ) : (
            <>
              <button className="outline" onClick={generate}>
                <Sparkles />
                {out ? "重新生成" : "生成建议"}
              </button>
              {out.trim() &&
                (review ? (
                  <button
                    className="primary"
                    onClick={() => {
                      setTask("revise");
                      setPrompt("请按以下审稿意见修订正文：\n" + out);
                      setOut("");
                      setError("");
                    }}
                  >
                    按建议修稿
                  </button>
                ) : (
                  <>
                    <button
                      className={
                        batch || req.short || task === "revise" ? "primary" : ""
                      }
                      onClick={() => accept()}
                    >
                      {batch ? "追加章节" : req.short ? "采用" : "替换"}
                    </button>
                    {!batch && !req.short && task !== "revise" && (
                      <button className="primary" onClick={() => accept(true)}>
                        追加到末尾
                      </button>
                    )}
                  </>
                ))}
            </>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
