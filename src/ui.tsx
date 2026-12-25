import { useState } from "react";
import { FolderOpen } from "lucide-react";
import { desktop, folderOf, pickFolder, showFolder } from "./storage";
import { folderName } from "./folderBook";
import { Dialog } from "./Dialog";
export { Dialog } from "./Dialog";
import { book, type Book } from "./model";
import { GenreField } from "./GenreField";
import { Assist } from "./Assistant";
export type Info = Pick<Book, "title" | "genre" | "tags">;
export function BookInfo({
  initial,
  close,
  submit,
}: {
  initial?: Book;
  close: () => void;
  submit: (data: Info, path: string, name: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(initial?.title ?? ""),
    [base] = useState(() => initial ?? book("", "", 3)),
    [tags, setTags] = useState(initial?.tags),
    [genre, setGenre] = useState(initial?.genre ?? "");
  const [path, setPath] = useState(initial ? (folderOf(initial) ?? "") : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = folderName(title);
  const canCreate =
    !!title.trim() && (!desktop || !!initial || (!!path && !!name));
  async function choose() {
    setError("");
    try {
      if (initial) await showFolder(path);
      else {
        const dir = await pickFolder(true);
        if (dir) setPath(dir);
      }
    } catch (e) {
      setError(String(e));
    }
  }
  const draft = { ...base, title, genre, tags };
  return (
    <Dialog
      title={initial ? "编辑书籍信息" : "新建书籍"}
      close={() => {
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canCreate || busy) return;
          setBusy(true);
          setError("");
          try {
            await submit(
              { title: title.trim(), genre: genre.trim(), tags },
              path,
              name,
            );
          } catch (e) {
            setError(String(e));
            setBusy(false);
          }
        }}
      >
        <label>
          <span className="row between">
            书名
            <Assist
              field="书名"
              task="name"
              short={50}
              value={title}
              book={draft}
              change={setTitle}
            />
          </span>
          <input
            aria-label="书名"
            autoFocus
            required
            maxLength={50}
            placeholder="给故事起个名字"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <GenreField
          label="作品类型"
          book={draft}
          change={(value) => {
            setGenre(value.genre);
            setTags(value.tags);
          }}
        />
        {desktop && (!initial || path) && (
          <div className="book-location">
            <b>{initial ? "书籍文件夹" : "保存位置"}</b>
            <button
              type="button"
              className="outline"
              onClick={choose}
              disabled={busy}
            >
              <FolderOpen />
              <span dir="auto">{path || "选择保存到哪个文件夹"}</span>
              <strong>{initial ? "打开" : path ? "更改" : "浏览"}</strong>
            </button>
            <small>
              {initial
                ? "修改书名不会移动或重命名文件夹。"
                : path && name
                  ? "将创建 " + path.replace(/[\\/]$/, "") + "\\" + name
                  : "星程会在所选位置新建一个以书名命名的文件夹。"}
            </small>
          </div>
        )}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            取消
          </button>
          <button className="primary" disabled={!canCreate || busy}>
            {busy ? "保存中…" : initial ? "保存更改" : "创建并进入设定"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
