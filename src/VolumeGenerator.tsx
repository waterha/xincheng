import { useState } from "react";
import { useGenerationQueue } from "./GenerationQueue";
import { Settings, Sparkles } from "lucide-react";
import { Dialog } from "./Dialog";
import type { Book, Library } from "./model";
import {
  applyVolumeOutlines,
  validVolumeRange,
  assignedVolumes,
} from "./volumes";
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
  const [start, setStart] = useState(assignedVolumes(book).length + 1);
  const [end, setEnd] = useState(assignedVolumes(book).length + 3);
  const [length, setLength] = useState(1500);
  const [prompt, setPrompt] = useState("");
  const queue = useGenerationQueue();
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
        " 字。目标范围内已有的卷名和走向是作者的剧情依据，请概括本卷目标、主线发展、重要转折与卷末状态，参考范围外的分卷衔接剧情，只返回指定范围。具体章节和场景留到第三步规划，不要输出建议、分析、提问或聊天内容。",
    },
    prompt,
  );
  const valid = validVolumeRange(range);
  const dismiss = close;
  function generate() {
    if (!valid) return;
    const targetIds = assignedVolumes(book)
      .slice(start - 1, end)
      .map((v) => v.id);
    queue.add({
      title: `${book.title} · 第 ${start} 卷至第 ${end} 卷`,
      field: "分卷大纲",
      bookId: book.id,
      available: () =>
        targetIds.every((id) => book.volumes.some((v) => v.id === id)) &&
        targetIds.every(
          (id, i) => assignedVolumes(book)[start - 1 + i]?.id === id,
        ),
      run: async (signal, progress, commit) => {
        const resolved = compose(
          config(lib),
          {
            book,
            task: "volumeBatch",
            field: "分卷大纲",
            value: "",
            count,
            volumeRange: range,
            extra: `仅生成第 ${start} 卷至第 ${end} 卷，共 ${count} 卷，每卷约 ${length} 字。以范围内已有内容为依据概括本卷目标、主线走向、重要转折与卷末状态，衔接前后卷。具体章节和场景留到第三步规划。`,
          },
          prompt,
        );
        progress(`正在生成第 ${start} 卷至第 ${end} 卷`);
        const raw = await completion(
          resolved.profile,
          sessionKeys.get(resolved.profile.id) ?? "",
          resolved.messages,
          AbortSignal.any([signal, AbortSignal.timeout(120000)]),
        );
        const generated = parseVolumeBatch(raw, count, length, start);
        commit(() => {
          applyVolumeOutlines(book, range, generated);
          applied();
        });
      },
    });
    close();
  }
  return (
    <Dialog title="AI 生成分卷大纲" close={dismiss}>
      <div className="assistant generator">
        <p className="muted">
          生成卷级剧情走向，明确目标、主线和卷末承接。逐章事件与场景细节在第三步规划。
        </p>
        <div className="rangeFields volumeFields">
          <b>生成参数</b>
          <label>
            起始卷号
            <input
              type="number"
              min={1}
              step={1}
              value={start}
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
            {start > assignedVolumes(book).length + 1 &&
              "跳过的卷号会保留为空卷，补全后才能进入章节规划。"}
          </small>
        )}
        <label>
          补充要求（选填）
          <textarea
            rows={2}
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
          <button className="icon" aria-label="设置助手" onClick={settings}>
            <Settings />
          </button>
        </div>
        {request.references && (
          <div className="aiSources">
            <b>本次参考</b>
            {request.references}
          </div>
        )}
        <footer>
          <button onClick={dismiss}>取消</button>
          {!request.profile.endpoint || !request.profile.model ? (
            <button className="primary" onClick={settings}>
              配置模型
            </button>
          ) : (
            <button className="primary" disabled={!valid} onClick={generate}>
              <Sparkles />
              开始生成
            </button>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
