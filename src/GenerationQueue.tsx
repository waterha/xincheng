import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  ListOrdered,
  RotateCcw,
  X,
} from "lucide-react";
import type { GenerationQueue } from "./generationJobs";
import { current, label, type Book } from "./model";

export const GenerationContext = createContext<GenerationQueue | null>(null);
export function useGenerationQueue() {
  const queue = useContext(GenerationContext);
  if (!queue) throw Error("生成队列尚未初始化");
  return queue;
}
export function generationTitle(book?: Book, field = "") {
  if (!book) return "灵感笔记";
  const { v, c } = current(book);
  const chapterTask = /章节|正文|审稿|修稿/.test(field);
  const volumeTask = chapterTask || /本卷走向|卷名/.test(field);
  return [
    book.title,
    volumeTask && v && label(book.volumes.indexOf(v), "卷", v.title),
    chapterTask && c && c.title,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function GenerationQueuePanel({ queue }: { queue: GenerationQueue }) {
  useSyncExternalStore(queue.subscribe, queue.snapshot);
  const [collapsed, collapse] = useState(false);
  if (!queue.tasks.length) return null;
  const pending = queue.tasks.filter((task) =>
    ["queued", "running"].includes(task.status),
  ).length;
  return (
    <aside
      className={"generationQueue" + (collapsed ? " collapsed" : "")}
      aria-label="AI 生成队列"
    >
      <header>
        <ListOrdered />
        <b>生成队列</b>
        <small>{pending ? `${pending} 项进行中` : "任务已结束"}</small>
        <button
          className="icon"
          aria-label={collapsed ? "展开生成队列" : "收起生成队列"}
          onClick={() => collapse(!collapsed)}
        >
          {collapsed ? <ChevronUp /> : <ChevronDown />}
        </button>
      </header>
      {!collapsed && (
        <>
          <div className="generationTasks" aria-live="polite">
            {[...queue.tasks].reverse().map((task) => (
              <article
                key={task.id}
                className={"generationTask " + task.status}
              >
                <b>{task.title}</b>
                <div className="row">
                  {task.status === "running" ? (
                    <LoaderCircle className="spin" />
                  ) : task.status === "succeeded" ? (
                    <Check />
                  ) : null}
                  <span>
                    {task.status === "queued"
                      ? `等待生成${task.field}`
                      : task.status === "running"
                        ? `正在生成${task.field}`
                        : task.status === "succeeded"
                          ? `${task.field}已写入`
                          : task.status === "failed"
                            ? `${task.field}生成失败`
                            : "已取消"}
                  </span>
                </div>
                {task.detail && task.status !== "succeeded" && (
                  <small>{task.detail}</small>
                )}
                <div className="row">
                  {["queued", "running"].includes(task.status) ? (
                    <button
                      className="link"
                      onClick={() => queue.cancel(task.id)}
                    >
                      <X />
                      取消
                    </button>
                  ) : ["failed", "cancelled"].includes(task.status) ? (
                    <button
                      className="link"
                      onClick={() => queue.retry(task.id)}
                    >
                      <RotateCcw />
                      重试
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
          <footer>
            <button className="link" onClick={() => queue.clearFinished()}>
              清除已结束任务
            </button>
          </footer>
        </>
      )}
    </aside>
  );
}
