import { useState } from "react";
import { Check } from "lucide-react";
import { Dialog } from "./Dialog";
export { Dialog } from "./Dialog";
import { genres, type Book } from "./model";
import { Assist } from "./Assistant";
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
              genre: genre.trim(),
              cover,
            });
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
              book={initial}
              extra={"类型：" + genre}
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
        <label>
          <span className="row between">
            作品类型
            <Assist
              field="作品类型"
              task="name"
              short={16}
              value={genre}
              book={initial}
              extra={"书名：" + title}
              change={setGenre}
            />
          </span>
          <input
            aria-label="作品类型"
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
