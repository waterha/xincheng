import { useState } from "react";
import { Files } from "lucide-react";
import { chapters, type Book } from "./model";
import { assignChapterRange, assignedVolumes } from "./volumes";

export function VolumeAssignment({
  book,
  update,
}: {
  book: Book;
  update: () => void;
}) {
  const [start, setStart] = useState(1);
  const [end, setEnd] = useState(1);
  const [number, setNumber] = useState(1);
  const [message, report] = useState("");
  const all = chapters(book);
  const valid =
    [start, end, number].every((n) => Number.isSafeInteger(n) && n > 0) &&
    start <= end &&
    end <= all.length;
  function input(name: string, value: number, change: (value: number) => void) {
    return (
      <input
        aria-label={name}
        type="number"
        min={1}
        step={1}
        value={value || ""}
        onChange={(e) => {
          change(Number(e.target.value));
          report("");
        }}
      />
    );
  }
  return (
    <section className="volumeAssignment block" aria-label="按章节范围划分卷">
      <div className="row">
        <Files />
        <b>按章节范围划分卷</b>
      </div>
      <p className="muted">
        可先在规划页写章节大纲，再将章节划入分卷。目前共 {all.length} 章，
        {assignedVolumes(book).length} 卷。
      </p>
      <div className="assignmentFields">
        <label>起始章号{input("划分起始章号", start, setStart)}</label>
        <label>结束章号{input("划分结束章号", end, setEnd)}</label>
        <label>设为第几卷{input("划分目标卷号", number, setNumber)}</label>
        <button
          className="primary"
          disabled={!valid}
          onClick={() => {
            try {
              assignChapterRange(book, start, end, number);
              update();
              report(`已将第 ${start} 章至第 ${end} 章划为第 ${number} 卷。`);
            } catch (error) {
              report((error as Error).message);
            }
          }}
        >
          划分为第 {number || "…"} 卷
        </button>
      </div>
      {!all.length ? (
        <small>尚无章节，请先到规划页新建或生成章节大纲。</small>
      ) : (
        <small>
          选中章节将成为目标卷的完整章节列表，原目标卷中未选中的章节移至待分卷章节。章号随分卷顺序更新，章纲、正文、纪要和历史版本保留。
        </small>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
