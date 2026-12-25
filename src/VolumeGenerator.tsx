import { useEffect, useRef, useState } from "react";
import { Settings, Sparkles } from "lucide-react";
import { Dialog } from "./Dialog";
import type { Book, Library } from "./model";
import { applyVolumeOutlines, validVolumeRange } from "./volumes";
import {
  completion,
  compose,
  config,
  parseVolumeBatch,
  sessionKeys,
} from "./writing";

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
  applied: () => void;
}) {
  const [start, setStart] = useState(book.volumes.length + 1);
  const [end, setEnd] = useState(book.volumes.length + 3);
  const [length, setLength] = useState(1500);
  const [prompt, setPrompt] = useState("");
  const [error, report] = useState("");
  const [busy, wait] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const cfg = config(lib);
  const count = end - start + 1;
  const range = { start, end, length };
  const request = compose(
    cfg,
    {
      book,
      task: "volumeBatch",
      field: "分卷大纲",
      value: "",
      count,
      volumeRange: range,
      extra:
        "仅生成第 " +
        start +
        " 卷至第 " +
        end +
        " 卷（含首尾），共 " +
        count +
        " 卷，每卷分卷大纲约 " +
        length +
        " 字。目标范围内已有的卷名和走向是作者的剧情依据，请在其基础上扩写或按补充要求修改。参考范围外的分卷衔接剧情，只返回指定范围。直接写出具体事件、冲突、转折和收束，不要输出建议、分析、提问或聊天内容。",
    },
    prompt,
  );
  const valid = validVolumeRange(range);
  function dismiss() {
    if (busy && !confirm("生成仍在进行，关闭会停止生成。确定关闭？")) return;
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
      const generated = parseVolumeBatch(raw, count, length, start);
      applyVolumeOutlines(book, range, generated);
      applied();
      close();
    } catch (e) {
      report(ctrl.signal.aborted ? "已停止生成。" : (e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog title="AI 生成分卷大纲" close={dismiss}>
      <div className="assistant generator">
        <div className="rangeFields volumeFields">
          <b>生成参数</b>
          <label>
            起始卷号
            <input
              type="number"
              min={1}
              step={1}
              value={start}
              disabled={busy}
              onChange={(e) => setStart(Number(e.target.value))}
            />
          </label>
          <label>
            结束卷号
            <input
              type="number"
              min={start || 1}
              step={1}
              value={end}
              disabled={busy}
              onChange={(e) => setEnd(Number(e.target.value))}
            />
          </label>
          <label>
            每卷大纲约字数
            <input
              type="number"
              min={1000}
              step={100}
              value={length}
              disabled={busy}
              onChange={(e) => setLength(Number(e.target.value))}
            />
          </label>
        </div>
        {!valid && (
          <p className="danger" role="alert">
            起止卷号须为正整数，结束卷号不能小于起始卷号，每卷大纲字数不能低于
            1000。
          </p>
        )}
        {valid && (
          <small>
            生成第 {start} 卷至第 {end} 卷，共 {count}{" "}
            卷。生成成功后直接写入对应位置，已有卷仅更新卷名和走向，章节与正文保留。
            {start > book.volumes.length + 1 &&
              "跳过的卷号会保留为空卷，补全后才能进入章节规划。"}
          </small>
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
              {!request.profile.endpoint || !request.profile.model ? (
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
