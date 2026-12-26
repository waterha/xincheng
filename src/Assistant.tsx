import {
  characterFields,
  fieldNames,
  parseCharacter,
  parseIdentity,
  type ProfileData,
} from "./characters";
import { createContext, useContext, useState } from "react";
import { generationTitle, useGenerationQueue } from "./GenerationQueue";
import { Sparkles, Settings } from "lucide-react";
import { current, type Library, type Book } from "./model";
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
import { formatWritingText } from "./writingLayout";

export type Request = Target & { available?: () => boolean } & (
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
  const queue = useGenerationQueue();
  const [prompt, setPrompt] = useState("");
  const [task, setTask] = useState(req.task);
  const [volumeLength, setVolumeLength] = useState(req.volumeLength ?? 1500);
  const invalidLength =
    task === "volume" &&
    (!Number.isSafeInteger(volumeLength) || volumeLength < 1000);
  const target = {
    ...req,
    task,
    volumeLength: task === "volume" ? volumeLength : undefined,
  };
  const { profile, skill, source, messages, references, stage } = compose(
    config(lib),
    target,
    prompt,
  );
  function generate() {
    if (invalidLength) return;
    const bound = req.book;
    const entity = bound && current(bound);
    const chapterTask = [
      "draft",
      "revise",
      "review",
      "memo",
      "blueprint",
    ].includes(task);
    const person =
      bound && req.character && req.character.index >= 0
        ? bound.cast[req.character.index]
        : undefined;
    queue.add({
      title: generationTitle(bound, req.field),
      field:
        task === "volume"
          ? "本卷走向"
          : task === "review"
            ? "审稿意见"
            : task === "revise"
              ? "章节修稿"
              : req.field,
      bookId: bound?.id,
      available: () => {
        if (req.available?.() === false) return false;
        if (!bound) return true;
        const latest = lib.books.find((book) => book.id === bound.id);
        if (!latest) return false;
        if (person && !latest.cast.includes(person)) return false;
        if (
          (task === "volume" || (task === "name" && req.field === "卷名")) &&
          entity?.v &&
          !latest.volumes.includes(entity.v)
        )
          return false;
        if (
          chapterTask &&
          entity?.c &&
          !latest.volumes.some((v) => v.chapters.includes(entity.c))
        )
          return false;
        return true;
      },
      run: async (signal, progress, commit) => {
        const latest = lib.books.find((book) => book.id === bound?.id);
        const owner =
          chapterTask && entity?.c
            ? latest?.volumes.find((v) => v.chapters.includes(entity.c))
            : undefined;
        const book =
          latest && bound
            ? {
                ...latest,
                volume: owner?.id ?? entity?.v?.id ?? bound.volume,
                chapter: entity?.c?.id ?? bound.chapter,
              }
            : bound;
        const resolved = compose(
          config(lib),
          {
            ...target,
            book,
            character:
              person && latest && target.character
                ? { ...target.character, index: latest.cast.indexOf(person) }
                : target.character,
          },
          prompt,
        );
        progress("正在生成内容，完成后自动写入");
        const response = await completion(
          resolved.profile,
          sessionKeys.get(resolved.profile.id) ?? "",
          resolved.messages,
          AbortSignal.any([signal, AbortSignal.timeout(120000)]),
        );
        const result =
          "applyProfile" in req || req.short
            ? response.trim()
            : formatWritingText(response);
        if (!result) throw Error("模型返回了空内容，原内容已保留。");
        if ("applyProfile" in req) {
          const data = parseCharacter(result);
          commit(() => req.applyProfile(data, false));
        } else {
          if (req.character?.key === "role") parseIdentity(result);
          if (req.short && (result.length > req.short || /[\r\n]/.test(result)))
            throw Error("生成内容超出字段长度，请调整要求后重试。");
          commit(() => {
            if (task === "review" && entity?.c) entity.c.review = result;
            else req.change(result);
          });
        }
      },
    });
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
                disabled={k !== "draft" && !req.value.trim()}
                className={k === task ? "active" : ""}
                onClick={() => setTask(k)}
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
          <button className="icon" aria-label="设置助手" onClick={settings}>
            <Settings />
          </button>
        </div>
        <small>
          {tasks[task][0]} · {source}模板 / Skill · {skill?.name || "未绑定"}
        </small>
        {references && (
          <div className="aiSources">
            <b>本次参考</b>
            {references}
          </div>
        )}
        {task === "volume" && (
          <small>
            本次生成卷级剧情走向。具体章节、场景和对白留到第三步规划。
          </small>
        )}
        {task === "volume" && (
          <label>
            卷大纲大约字数
            <input
              type="number"
              min={1000}
              step={100}
              value={volumeLength}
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
        <small>提交后可继续编辑，生成完成会自动写入对应位置。</small>
        <footer>
          {!profile.endpoint || !profile.model ? (
            <button className="primary" onClick={settings}>
              配置助手
            </button>
          ) : (
            <button
              className="primary"
              disabled={invalidLength}
              onClick={generate}
            >
              <Sparkles />
              开始生成
            </button>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
