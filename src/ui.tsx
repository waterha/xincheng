import { useRef, useEffect, useState, type ReactNode } from "react";
import { X, Check } from "lucide-react";
import { genres, type Book, type Library } from "./model";
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button aria-label="关闭" className="icon" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
export function Cover({ title, cover }: { title: string; cover: number }) {
  return (
    <div className={"cover c" + cover} aria-hidden>
      <b>{title.slice(0, 7)}</b>
    </div>
  );
}
export type Info = Pick<Book, "title" | "genre" | "cover">;
export function BookInfo({
  initial,
  close,
  submit,
}: {
  initial?: Book;
  close: () => void;
  submit: (data: Info) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? ""),
    [genre, setGenre] = useState(initial?.genre ?? ""),
    [cover, setCover] = useState(initial?.cover ?? 3);
  return (
    <Dialog title={initial ? "编辑书籍信息" : "新建书籍"} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim())
            submit({
              title: title.trim(),
              genre: genre.trim() || "未分类",
              cover,
            });
        }}
      >
        <label>
          书名
          <input
            autoFocus
            required
            maxLength={50}
            placeholder="给故事起个名字"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          作品类型
          <input
            list="genres"
            maxLength={16}
            placeholder="选择或输入类型"
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
          />
        </label>
        <datalist id="genres">
          {genres.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </datalist>
        <label>书籍封面</label>
        <div className="covers">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <button
              key={i}
              type="button"
              aria-label={"封面 " + (i + 1)}
              className={cover === i ? "chosen" : ""}
              onClick={() => setCover(i)}
            >
              <Cover title={title || "书名"} cover={i} />
              {cover === i && <Check />}
            </button>
          ))}
        </div>
        <footer>
          <button type="button" onClick={close}>
            取消
          </button>
          <button className="primary" disabled={!title.trim()}>
            {initial ? "保存更改" : "创建并进入设定"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
export const aiKey = { value: "" };
export function Preferences({
  lib,
  close,
  save,
}: {
  lib: Library;
  close: () => void;
  save: () => void;
}) {
  return (
    <Dialog title="偏好设置" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          lib.goal = Number(data.get("goal"));
          lib.size = Number(data.get("size"));
          lib.endpoint = String(data.get("endpoint")).trim();
          lib.model = String(data.get("model")).trim();
          aiKey.value = String(data.get("key")).trim();
          save();
          close();
        }}
      >
        <div className="two">
          <label>
            每日目标（字）
            <input
              name="goal"
              type="number"
              min="1"
              max="999999"
              required
              defaultValue={lib.goal}
            />
          </label>
          <label>
            正文字号
            <select name="size" defaultValue={lib.size}>
              {[16, 18, 20, 22, 24].map((s) => (
                <option key={s} value={s}>
                  {s} px
                </option>
              ))}
            </select>
          </label>
        </div>
        <h3>AI 写作助手 · 可选</h3>
        <p className="muted">
          仅在点击生成时向下方地址发送书籍设定、故事走向和相关正文片段。请使用可信且允许浏览器访问的兼容接口。密钥仅保留至页面刷新。
        </p>
        <label>
          Chat Completions 完整地址
          <input
            name="endpoint"
            type="url"
            defaultValue={lib.endpoint}
            placeholder="https://…/v1/chat/completions"
          />
        </label>
        <div className="two">
          <label>
            模型名称
            <input name="model" defaultValue={lib.model} />
          </label>
          <label>
            API 密钥
            <input
              name="key"
              type="password"
              autoComplete="off"
              defaultValue={aiKey.value}
            />
          </label>
        </div>
        <p className="muted">
          数据仅保存在当前浏览器。请定期从书籍菜单导出 JSON 备份。
        </p>
        <footer>
          <button className="primary">保存设置</button>
        </footer>
      </form>
    </Dialog>
  );
}
