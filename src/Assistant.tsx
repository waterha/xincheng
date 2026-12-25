import {
  characterFields,
  fieldNames,
  parseCharacter,
  parseIdentity,
  type ProfileData,
} from "./characters";
import { createContext, useContext, useState, useEffect, useRef } from "react";
import { Sparkles, Settings } from "lucide-react";
import { type Library, type Book } from "./model";
import {
  config,
  compose,
  completion,
  sessionKeys,
  stages,
  tasks,
  type Task,
  type Target,
} from "./writing";
import { Dialog } from "./Dialog";

export type Request = Target &
  (
    | { change: (s: string) => void }
    | {
        applyProfile: (data: ProfileData, onlyEmpty: boolean) => void;
        hasBlanks: boolean;
      }
  );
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
    [preview, setPreview] = useState<ProfileData>(),
    [out, setOut] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [task, setTask] = useState(req.task),
    [volumeLength, setVolumeLength] = useState(req.volumeLength ?? 1500);
  const invalidLength =
    task === "volume" &&
    (!Number.isSafeInteger(volumeLength) || volumeLength < 1000);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const { profile, skill, source, messages, references, stage } = compose(
    config(lib),
    {
      ...req,
      task,
      volumeLength: task === "volume" ? volumeLength : undefined,
    },
    prompt,
  );
  const review = task === "review";
  async function generate() {
    if (busy || invalidLength) return;
    setBusy(true);
    setPreview(undefined);
    setError("");
    const ctrl = (controller.current = new AbortController());
    const timeout = setTimeout(() => ctrl.abort(), 120000);
    try {
      const response = await completion(
        profile,
        sessionKeys.get(profile.id) ?? "",
        messages,
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;
      if ("applyProfile" in req) setPreview(parseCharacter(response));
      else setOut(response);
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
  function acceptProfile(onlyEmpty: boolean) {
    if ("applyProfile" in req) {
      if (!preview) return;
      req.applyProfile(preview, onlyEmpty);
      close();
    }
  }
  function accept(append = false) {
    if (!("change" in req)) return;
    const result = out.trim();
    if (req.character?.key === "role") {
      try {
        parseIdentity(result);
      } catch (e) {
        setError((e as Error).message);
        return;
      }
    }
    if (req.short && (result.length > req.short || /[\r\n]/.test(result))) {
      setError("请将生成内容编辑为一行，最多 " + req.short + " 个字符。");
      return;
    }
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
        {references && (
          <div className="aiSources">
            <b>本次参考</b>
            {references}
          </div>
        )}
        {task === "volume" && (
          <label>
            卷大纲大约字数
            <input
              type="number"
              min={1000}
              step={100}
              value={volumeLength}
              disabled={busy}
              onChange={(e) => setVolumeLength(Number(e.target.value))}
            />
            {invalidLength && (
              <small className="danger" role="alert">
                请填写不少于 1000 的整数字数。
              </small>
            )}
          </label>
        )}
        <label>
          创作指令
          <textarea
            rows={3}
            value={prompt}
            disabled={busy}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="可补充要求，留空则按模板生成"
          />
        </label>
        <details>
          <summary>预览本次提示词与书稿资料</summary>
          <div className="pre">
            {messages.map((x) => x.content).join("\n\n")}
          </div>
        </details>
        {!profile.endpoint || !profile.model ? (
          <p>请先在「API 设置」中配置此阶段使用的模型。</p>
        ) : null}
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
        {preview && (
          <dl className="personPreview">
            {characterFields.map((key) => (
              <div key={key}>
                <dt>{fieldNames[key]}</dt>
                <dd>{preview[key]}</dd>
              </div>
            ))}
          </dl>
        )}
        {out && (
          <label>
            {review ? "审稿意见" : "生成内容"}
            <textarea
              rows={8}
              value={out}
              onChange={(e) => setOut(e.target.value)}
            />
          </label>
        )}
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
              <button
                className="outline"
                disabled={invalidLength}
                onClick={generate}
              >
                <Sparkles />
                {out || preview
                  ? "重新生成"
                  : "applyProfile" in req
                    ? "生成角色"
                    : "生成内容"}
              </button>
              {preview && "applyProfile" in req && req.hasBlanks && (
                <button className="outline" onClick={() => acceptProfile(true)}>
                  只补空白项
                </button>
              )}
              {preview && (
                <button
                  className="primary"
                  onClick={() => acceptProfile(false)}
                >
                  采用完整档案
                </button>
              )}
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
                    按审稿意见修稿
                  </button>
                ) : (
                  <>
                    <button
                      className={
                        req.short || task === "revise" ? "primary" : ""
                      }
                      onClick={() => accept()}
                    >
                      {req.short ? "采用" : "替换"}
                    </button>
                    {!req.short && task !== "revise" && (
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
