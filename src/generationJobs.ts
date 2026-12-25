export type GenerationStatus =
  "queued" | "running" | "succeeded" | "failed" | "cancelled";
export type GenerationJob = {
  title: string;
  field: string;
  bookId?: string;
  available?: () => boolean;
  run: (
    signal: AbortSignal,
    progress: (text: string) => void,
    commit: (apply: () => void) => void,
  ) => Promise<void>;
};
export type GenerationTask = GenerationJob & {
  id: string;
  status: GenerationStatus;
  detail: string;
  controller?: AbortController;
};

export class GenerationQueue {
  tasks: GenerationTask[] = [];
  private listeners = new Set<() => void>();
  private running = false;
  private version = 0;
  private available: (bookId?: string) => boolean;
  private saved: (bookId?: string) => void;
  constructor(
    available: (bookId?: string) => boolean = () => true,
    saved: (bookId?: string) => void = () => {},
  ) {
    this.available = available;
    this.saved = saved;
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.version;
  private emit() {
    this.version++;
    this.listeners.forEach((listener) => listener());
  }
  private check(task: GenerationTask) {
    if (!this.available(task.bookId) || task.available?.() === false)
      throw Error("生成位置已被删除或移至回收站，未写入内容。");
  }
  add(job: GenerationJob) {
    const task: GenerationTask = {
      ...job,
      id: crypto.randomUUID(),
      status: "queued",
      detail: "",
    };
    this.tasks.push(task);
    this.emit();
    void this.pump();
    return task.id;
  }
  cancel(id: string) {
    const task = this.tasks.find((task) => task.id === id);
    if (!task || !["queued", "running"].includes(task.status)) return;
    task.status = "cancelled";
    task.controller?.abort();
    this.emit();
  }
  retry(id: string) {
    const task = this.tasks.find((task) => task.id === id);
    if (!task || !["failed", "cancelled"].includes(task.status)) return;
    task.status = "queued";
    task.detail = "";
    // Retried tasks run after tasks already waiting.
    this.tasks = [...this.tasks.filter((entry) => entry !== task), task];
    this.emit();
    void this.pump();
  }
  clearFinished() {
    this.tasks = this.tasks.filter((task) =>
      ["queued", "running"].includes(task.status),
    );
    this.emit();
  }
  hasPending(bookId?: string) {
    return this.tasks.some(
      (task) =>
        (!bookId || task.bookId === bookId) &&
        ["queued", "running"].includes(task.status),
    );
  }
  private async pump() {
    if (this.running) return;
    this.running = true;
    try {
      let task: GenerationTask | undefined;
      while ((task = this.tasks.find((task) => task.status === "queued"))) {
        const active = task;
        const controller = (active.controller = new AbortController());
        active.status = "running";
        this.emit();
        try {
          this.check(active);
          await active.run(
            controller.signal,
            (text) => {
              if (!controller.signal.aborted) {
                active.detail = text;
                this.emit();
              }
            },
            (apply) => {
              controller.signal.throwIfAborted();
              this.check(active);
              apply();
              this.saved(active.bookId);
            },
          );
          if (!controller.signal.aborted) {
            active.status = "succeeded";
            // Completed history needs only display metadata, not captured manuscripts.
            active.run = async () => {};
            active.available = undefined;
          }
        } catch (error) {
          if (!controller.signal.aborted) {
            active.status = "failed";
            active.detail =
              error instanceof Error ? error.message : String(error);
          }
        } finally {
          active.controller = undefined;
          this.emit();
        }
      }
    } finally {
      this.running = false;
    }
  }
}
