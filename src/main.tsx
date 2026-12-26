import {
  useState,
  useEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { GenerationQueue } from "./generationJobs";
import { GenerationContext, GenerationQueuePanel } from "./GenerationQueue";
import { createRoot } from "react-dom/client";
import {
  desktop,
  loadLibrary,
  loadManuscript,
  saveLibrary,
  beforeClose,
  markChanged,
  pickFolder,
  createFolder,
  readBookFolder,
  folderOf,
  showFolder,
  unavailable,
} from "./storage";
import { folderName } from "./folderBook";
import { needsText, releaseText } from "./manuscripts";
import {
  LibraryBig,
  Trash2,
  Lightbulb,
  ChartNoAxesColumn,
  Settings,
  Target,
  Plus,
  Upload,
  FolderOpen,
  FolderInput,
  ArrowRight,
  BookOpen,
  Search,
  LayoutGrid,
  List,
  Ellipsis,
  Clock3,
  PenLine,
  Download,
  RotateCcw,
  FileText,
  Menu,
  X,
  ChevronDown,
  History,
  HardDrive,
  NotebookPen,
} from "lucide-react";
import {
  type Library,
  type Book,
  type Note,
  day,
  ago,
  book,
  chapters,
  words,
  fmt,
  backup,
  restore,
  resumeStep,
  migrateBook,
  workflow,
  current,
  label,
  steps,
  download,
  manuscript,
  uid,
} from "./model";
import { loadPagekin } from "./pagekin";
import { examples } from "./examples";
import { tagList } from "./genres";
import { Dialog, BookInfo } from "./ui";
import { Preferences } from "./Preferences";
import { AskAI, Assist, Assistant, type Request } from "./Assistant";
import { Studio, titles } from "./Studio";
import "./style.css";
import { WritingEditor } from "./WritingEditor";
const nav = [
  ["我的书架", LibraryBig],
  ["灵感笔记", Lightbulb],
  ["写作统计", ChartNoAxesColumn],
  ["回收站", Trash2],
] as const;
let saving = Promise.resolve();
let revision = "",
  dirty = false,
  issue = "",
  timer = 0,
  pending = 0;
function App({ lib }: { lib: Library }) {
  const [generationQueue] = useState(
    () =>
      new GenerationQueue(
        (id) => !id || lib.books.some((book) => book.id === id && !book.trash),
        (id) => {
          const book = lib.books.find((book) => book.id === id);
          if (book) {
            book.modified = Date.now();
            book.done = false;
          }
          save(book);
        },
      ),
  );
  const queueVersion = useSyncExternalStore(
    generationQueue.subscribe,
    generationQueue.snapshot,
  );
  const [, redraw] = useReducer((n) => n + 1, 0);
  const [page, setPage] = useState(0),
    [mobile, setMobile] = useState(false),
    [filter, setFilter] = useState(0),
    [search, setSearch] = useState(""),
    [list, setList] = useState(false),
    [order, setOrder] = useState("modified");
  const [modelSetup, setModelSetup] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [preview, setPreview] = useState<{ book: Book; path: string }>();
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState<Book>(),
    [edit, setEdit] = useState<Book | null>(),
    [menu, setMenu] = useState<Book>(),
    [prefs, setPrefs] = useState(false),
    [request, setRequest] = useState<Request>(),
    [note, setNote] = useState<Note>(),
    [msg, notify] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const noteRef = useRef(note);
  noteRef.current = note;
  function writeGeneratedNote(
    original: Note,
    field: "title" | "body",
    value: string,
  ) {
    const existing = lib.notes.find((entry) => entry.id === original.id);
    const draft =
      existing ??
      (noteRef.current?.id === original.id ? noteRef.current : original);
    const result = { ...draft, [field]: value };
    if (existing) Object.assign(existing, result);
    else lib.notes.unshift(result);
    setNote((current) =>
      current?.id === original.id ? { ...current, [field]: value } : current,
    );
    save();
  }
  const books = active
    ? []
    : lib.books.filter((b) => !b.trash).sort((a, b) => b.modified - a.modified);
  const recent = books.find((b) => !b.done) ?? books[0];
  const selected = active
    ? []
    : lib.books
        .filter((b) =>
          page === 3
            ? b.trash
            : !b.trash &&
              (!filter || b.done === (filter === 2)) &&
              [b.title, b.genre, ...tagList(b)]
                .join(" ")
                .toLowerCase()
                .includes(search.trim().toLowerCase()),
        )
        .sort((a, b) =>
          order === "title"
            ? a.title.localeCompare(b.title, "zh")
            : order === "words"
              ? words(b) - words(a)
              : b.modified - a.modified,
        );
  function flush() {
    clearTimeout(timer);
    if (!dirty || issue === "conflict") return;
    dirty = false;
    pending++;
    const next = uid();
    saving = saving
      .then(async () => {
        if (issue === "conflict") return;
        try {
          await saveLibrary(revision, { lib, revision: next });
          revision = next;
          issue = "";
        } catch (e) {
          issue =
            e instanceof Error && e.message === "conflict"
              ? "conflict"
              : "error";
          dirty = true;
        }
      })
      .finally(() => {
        pending--;
        redraw();
      });
  }
  function save(changed: Book | undefined = active) {
    markChanged(changed);
    dirty = true;
    redraw();
    clearTimeout(timer);
    timer = window.setTimeout(flush, 200);
  }
  useEffect(() => {
    const exit = (e: BeforeUnloadEvent) => {
      flush();
      if (dirty || pending || issue) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const hide = () => {
      if (document.hidden) flush();
    };
    const unsubscribe = beforeClose(async () => {
      do {
        flush();
        await saving;
      } while (!issue && (dirty || pending));
      return !issue && !dirty;
    });
    window.addEventListener("beforeunload", exit);
    document.addEventListener("visibilitychange", hide);
    if (!revision) {
      dirty = true;
      flush();
    }
    return () => {
      unsubscribe?.();
      window.removeEventListener("beforeunload", exit);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  useEffect(() => {
    if (msg) {
      const id = setTimeout(() => notify(""), 3000);
      return () => clearTimeout(id);
    }
  }, [msg]);
  useEffect(() => {
    document.title = (active?.title ?? nav[page][0]) + " · 星程写作";
    window.scrollTo(0, 0);
  }, [page, active]);
  useEffect(() => {
    function back() {
      setImporting(false);
      setPreview(undefined);
      setActive(undefined);
      setMenu(undefined);
      setPrefs(false);
      setRequest(undefined);
      setEdit(undefined);
      setNote(undefined);
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  async function withText(b: Book, action: (book: Book) => void) {
    if (loading) return;
    if (desktop && needsText(b)) {
      setLoading(true);
      try {
        flush();
        await saving;
        await loadManuscript(b, revision);
      } catch (error) {
        if (error === "conflict") issue = "conflict";
        else notify("无法读取章节，请检查本地书库，原文件未被覆盖。");
        return;
      } finally {
        setLoading(false);
      }
    }
    action(b);
  }
  function open(b: Book) {
    b.step = resumeStep(b);
    history.pushState({}, "", location.href);
    setActive(b);
    b.modified = Date.now();
    save(b);
  }
  function go(n: number) {
    setPage(n);
    setMobile(false);
    setFilter(0);
    setSearch("");
  }
  const today = lib.log[day()] || 0;
  const status = issue
    ? "保存失败"
    : dirty || pending
      ? "保存中…"
      : "已保存到本地";
  useEffect(() => {
    if (desktop && !active && !edit && !loading && !dirty && !pending && !issue)
      lib.books
        .filter((book) => !generationQueue.hasPending(book.id))
        .forEach(releaseText);
  }, [active, edit, loading, status, queueVersion]);
  async function moveLocalBook(b: Book) {
    setLoading(true);
    try {
      const parent = await pickFolder(true);
      if (!parent) return;
      await createFolder(b, parent, folderName(b.title) || "未命名书稿");
      save();
      notify("书籍已保存到 " + folderOf(b));
    } catch (e) {
      notify("保存到文件夹失败，" + String(e));
    } finally {
      setLoading(false);
    }
  }
  function closeImport() {
    if (loading) return;
    setImporting(false);
    setImportError("");
    setPreview(undefined);
  }
  function addImported(b: Book) {
    lib.books.unshift(b);
    go(0);
    save();
    closeImport();
    notify("已导入《" + b.title + "》");
  }
  async function chooseBook() {
    if (loading) return;
    setLoading(true);
    setImportError("");
    try {
      const path = await pickFolder(false);
      if (!path) return;
      const b = await readBookFolder(path);
      const existing = lib.books.find(
        (x) =>
          x.id === b.id || folderOf(x)?.toLowerCase() === path.toLowerCase(),
      );
      if (existing) {
        if (existing.trash) {
          existing.trash = false;
          save();
        }
        go(0);
        closeImport();
        notify("《" + existing.title + "》已在书架中");
        return;
      }
      if (folderOf(b)) addImported(b);
      else setPreview({ book: b, path });
    } catch (e) {
      setImportError(
        e instanceof TypeError
          ? "书籍资料格式错误，请检查文件夹。"
          : String(e) || "无法读取书籍",
      );
    } finally {
      setLoading(false);
    }
  }
  async function confirmText() {
    if (!preview || loading) return;
    setLoading(true);
    try {
      await createFolder(preview.book, preview.path, null);
      addImported(preview.book);
    } catch (e) {
      setImportError("无法在该文件夹创建书籍。" + String(e));
    } finally {
      setLoading(false);
    }
  }
  const importBackup = async (file: File) => {
    try {
      const b = restore(await file.text());
      addImported(b);
    } catch {
      (desktop ? setImportError : notify)(
        "恢复失败，请选择星程导出的单本书 JSON 备份",
      );
    }
  };
  return (
    <AIProviders
      queue={generationQueue}
      ask={(r) =>
        setRequest({
          ...r,
          book: (r.book ?? active) ? { ...(r.book ?? active)! } : undefined,
        })
      }
    >
      <GenerationQueuePanel queue={generationQueue} />
      {active ? (
        <Studio
          book={active}
          lib={lib}
          save={save}
          back={() => history.back()}
          status={status}
          settings={(models = false) => {
            setModelSetup(models);
            setPrefs(true);
          }}
          edit={() => setEdit(active)}
        />
      ) : (
        <>
          <div className="mobilebar">
            <button
              className="icon"
              aria-label="导航"
              onClick={() => setMobile(true)}
            >
              <Menu />
            </button>
            <Brand />
          </div>
          {mobile && <div className="scrim" onClick={() => setMobile(false)} />}
          <aside className={mobile ? "show" : ""}>
            <Brand />
            <nav>
              {nav.map(([name, Icon], i) => (
                <button
                  className={page === i ? "active" : ""}
                  key={name}
                  onClick={() => go(i)}
                >
                  <Icon />
                  {name}
                </button>
              ))}
            </nav>
            <div className="spacer" />
            <button className="goal" onClick={() => setPrefs(true)}>
              <div className="row">
                <Target />
                今日写作
                <span className="spacer" />
                <small>{Math.floor((100 * today) / lib.goal)}%</small>
              </div>
              <div className="meter">
                <i
                  style={{
                    width: Math.min(100, (100 * today) / lib.goal) + "%",
                  }}
                />
              </div>
              <div>
                <b>{fmt(today)}</b> / {fmt(lib.goal)} 字
              </div>
            </button>
            <button
              className="profile"
              onClick={() => setPrefs(true)}
              aria-label="偏好设置"
            >
              <span className="avatar" />
              <span>
                本地作者
                <small>
                  <HardDrive />
                  {status}
                </small>
              </span>
              <Settings />
            </button>
          </aside>
          <main className="dashboard">
            <header>
              <h1>{nav[page][0]}</h1>
              <div className="row">
                {page === 0 && (
                  <>
                    <input
                      hidden
                      type="file"
                      accept=".json"
                      ref={input}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) importBackup(f);
                        e.target.value = "";
                      }}
                    />
                    <button
                      className="outline"
                      onClick={() =>
                        desktop ? setImporting(true) : input.current?.click()
                      }
                    >
                      {desktop ? <FolderInput /> : <Upload />}
                      {desktop ? "导入书籍" : "恢复 JSON 备份"}
                    </button>
                    <button className="primary" onClick={() => setEdit(null)}>
                      <Plus />
                      新建书籍
                    </button>
                  </>
                )}
                {page === 1 && (
                  <button
                    className="primary"
                    onClick={() => setNote({ id: uid(), title: "", body: "" })}
                  >
                    <Plus />
                    新建笔记
                  </button>
                )}
              </div>
            </header>
            {page === 0 && (
              <>
                {recent && (
                  <section className={"hero art" + recent.cover}>
                    <div className="kicker">
                      <History />
                      最近创作
                    </div>
                    <h2>{recent.title}</h2>
                    <div className="breadcrumb">{position(recent)}</div>
                    <button
                      className="primary"
                      onClick={() => withText(recent, open)}
                    >
                      {recent.done ? "通读全书" : "继续写作"}
                      <ArrowRight />
                    </button>
                  </section>
                )}
                <div className="tools">
                  <div className="tabs">
                    {["全部作品", "创作中", "已完结"].map((f, i) => (
                      <button
                        className={i === filter ? "selected" : ""}
                        key={i}
                        onClick={() => setFilter(i)}
                      >
                        {f}
                        {!i && <small>{books.length}</small>}
                      </button>
                    ))}
                  </div>
                  <div className="row filters">
                    <div className="search">
                      <Search />
                      <input
                        aria-label="搜索作品"
                        placeholder="搜索作品"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                      {search && (
                        <button className="icon" onClick={() => setSearch("")}>
                          <X />
                        </button>
                      )}
                    </div>
                    <div className="sort">
                      <select
                        aria-label="排序"
                        value={order}
                        onChange={(e) => setOrder(e.target.value)}
                      >
                        <option value="modified">最近修改</option>
                        <option value="words">字数最多</option>
                        <option value="title">书名排序</option>
                      </select>
                      <ChevronDown />
                    </div>
                    <div className="toggle">
                      {[LayoutGrid, List].map((Icon, i) => (
                        <button
                          key={i}
                          aria-label={i ? "列表视图" : "网格视图"}
                          className={list === !!i ? "active" : ""}
                          onClick={() => setList(!!i)}
                        >
                          <Icon />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}
            {(page === 0 || page === 3) && (
              <div className={"books" + (list ? " list" : "")}>
                {selected.map((b) => (
                  <article className="book" key={b.id}>
                    <button
                      className="open"
                      onClick={() =>
                        page === 3 ? setMenu(b) : withText(b, open)
                      }
                    >
                      <div className="info">
                        <h3>{b.title}</h3>
                        <div className="tags">
                          <span>{b.genre || "未分类"}</span>
                          <span className={b.done ? "finished" : "writing"}>
                            {b.done ? "已完结" : titles[resumeStep(b)]}
                          </span>
                        </div>
                        <div className="count">
                          {fmt(words(b))} 字 <em>·</em>{" "}
                          {b.volumes.filter((v) => !v.unassigned).length} 卷{" "}
                          <em>·</em> {chapters(b).length} 章
                        </div>
                        <small>
                          <Clock3 />
                          {ago(b.modified)}
                        </small>
                      </div>
                    </button>
                    <button
                      className="icon more"
                      aria-label={b.title + "菜单"}
                      onClick={() => setMenu(b)}
                    >
                      <Ellipsis />
                    </button>
                    {menu === b && (
                      <>
                        <div
                          className="catch"
                          onClick={() => setMenu(undefined)}
                        />
                        <div
                          className="popup"
                          onClick={() => setMenu(undefined)}
                        >
                          {b.trash ? (
                            <button
                              onClick={() => {
                                b.trash = false;
                                save();
                                notify("已恢复至书架");
                              }}
                            >
                              <RotateCcw />
                              恢复书籍
                            </button>
                          ) : (
                            <button onClick={() => withText(b, setEdit)}>
                              <PenLine />
                              编辑书籍
                            </button>
                          )}
                          {desktop && !folderOf(b) && !b.trash && (
                            <button onClick={() => withText(b, moveLocalBook)}>
                              <FolderInput />
                              保存到独立文件夹
                            </button>
                          )}
                          {folderOf(b) && (
                            <button
                              title={folderOf(b)}
                              onClick={() =>
                                showFolder(folderOf(b)!).catch((e) =>
                                  notify(String(e)),
                                )
                              }
                            >
                              <FolderOpen />
                              打开书籍文件夹
                            </button>
                          )}
                          <button onClick={() => withText(b, backup)}>
                            <Download />
                            导出备份
                          </button>
                          <button
                            onClick={() =>
                              withText(b, (book) =>
                                download(book.title + ".txt", manuscript(book)),
                              )
                            }
                          >
                            <FileText />
                            导出正文
                          </button>
                          <button
                            className="danger"
                            onClick={() => {
                              if (!b.trash) {
                                b.trash = true;
                                notify("已移至回收站");
                              } else if (
                                confirm(
                                  folderOf(b)
                                    ? "从书架移除《" +
                                        b.title +
                                        "》？磁盘上的文件夹和书稿会保留。"
                                    : "永久删除《" +
                                        b.title +
                                        "》及其全部内容？此操作无法撤销。",
                                )
                              ) {
                                lib.books = lib.books.filter((x) => x !== b);
                                if (lib.ai) delete lib.ai.books[b.id];
                              }
                              save();
                            }}
                          >
                            <Trash2 />
                            {b.trash
                              ? folderOf(b)
                                ? "从书架移除"
                                : "永久删除"
                              : "移至回收站"}
                          </button>
                        </div>
                      </>
                    )}
                  </article>
                ))}
                {!selected.length && (
                  <div className="empty">
                    <BookOpen />
                    {page === 3
                      ? "回收站为空"
                      : books.length
                        ? "没有符合条件的作品"
                        : "点击「新建书籍」，开始你的第一本小说"}
                  </div>
                )}
              </div>
            )}
            {page === 0 && unavailable.length > 0 && (
              <section className="missing-books">
                <strong>有书籍文件夹暂时无法访问</strong>
                <p>
                  请检查磁盘连接。如果书籍已移动，点击「导入书籍」重新选择文件夹。
                </p>
                {unavailable.map((link, i) => (
                  <div key={link.path} className="row between">
                    <span>
                      {link.title} · {link.path}
                    </span>
                    <button
                      onClick={() => {
                        unavailable.splice(i, 1);
                        save();
                      }}
                    >
                      移除记录
                    </button>
                  </div>
                ))}
              </section>
            )}
            {page === 1 && (
              <div className="books">
                {lib.notes.map((n) => (
                  <article key={n.id} className="book">
                    <button className="note" onClick={() => setNote({ ...n })}>
                      <h3>{n.title}</h3>
                      <p>{n.body}</p>
                    </button>
                  </article>
                ))}
                {!lib.notes.length && (
                  <div className="empty">
                    <NotebookPen />
                    把故事片段、人物对白和灵感记在这里
                  </div>
                )}
              </div>
            )}
            {page === 2 && <Stats lib={lib} books={books} />}
          </main>
        </>
      )}
      {note && (
        <Dialog title="灵感笔记" close={() => setNote(undefined)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!note.title.trim()) return;
              lib.notes = [note, ...lib.notes.filter((n) => n.id !== note.id)];
              save();
              setNote(undefined);
            }}
          >
            <label>
              <span className="row between">
                标题
                <Assist
                  task="name"
                  short={100}
                  field="笔记标题"
                  extra={note.body}
                  value={note.title}
                  change={(title) => writeGeneratedNote(note, "title", title)}
                />
              </span>
              <input
                aria-label="标题"
                required
                autoFocus
                value={note.title}
                onChange={(e) => setNote({ ...note, title: e.target.value })}
              />
            </label>
            <label>
              <span className="row between">
                内容
                <Assist
                  task="note"
                  field="笔记内容"
                  extra={note.title}
                  value={note.body}
                  change={(body) => writeGeneratedNote(note, "body", body)}
                />
              </span>
              <WritingEditor
                aria-label="内容"
                rows={9}
                value={note.body}
                onChange={(e) => setNote({ ...note, body: e.target.value })}
              />
            </label>
            <footer>
              {lib.notes.some((n) => n.id === note.id) && (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    if (confirm("删除这条笔记？")) {
                      lib.notes = lib.notes.filter((n) => n.id !== note.id);
                      save();
                      setNote(undefined);
                    }
                  }}
                >
                  删除
                </button>
              )}
              <button className="primary" disabled={!note.title.trim()}>
                保存笔记
              </button>
            </footer>
          </form>
        </Dialog>
      )}
      {importing && (
        <Dialog
          title={preview ? "确认导入书稿" : "导入书籍"}
          close={closeImport}
        >
          {!preview ? (
            <div className="import-options">
              <button disabled={loading} onClick={chooseBook}>
                <FolderOpen />
                <span>
                  <b>选择书籍文件夹</b>
                  <small>
                    打开星程书籍，或将 TXT、Markdown
                    文件夹作为一本书。每个子文件夹为一卷，每个文件为一章。
                  </small>
                </span>
                <ArrowRight />
              </button>
              <button disabled={loading} onClick={() => input.current?.click()}>
                <Upload />
                <span>
                  <b>恢复 JSON 备份</b>
                  <small>
                    选择星程导出的单本书备份，在本机书库恢复一个副本。
                  </small>
                </span>
                <ArrowRight />
              </button>
            </div>
          ) : (
            <>
              <h3>{preview.book.title}</h3>
              <small>{preview.path}</small>
              <p>
                {preview.book.volumes.length} 卷 ·{" "}
                {chapters(preview.book).length} 章 · {fmt(words(preview.book))}{" "}
                字
              </p>
              <div className="source-list">
                {preview.book.volumes.map((v) => (
                  <details key={v.id}>
                    <summary>
                      {v.title} · {v.chapters.length} 章
                    </summary>
                    {v.chapters.map((c) => (
                      <div key={c.id}>{c.title}</div>
                    ))}
                  </details>
                ))}
              </div>
              <p className="muted">
                后续修改会保存在此文件夹的 .xincheng
                目录中。原文件保持不变，之后不会自动同步。
              </p>
              <footer>
                <button
                  disabled={loading}
                  onClick={() => {
                    setPreview(undefined);
                    setImportError("");
                  }}
                >
                  返回
                </button>
                <button
                  disabled={loading}
                  className="primary"
                  onClick={confirmText}
                >
                  导入到书架
                </button>
              </footer>
            </>
          )}
          {loading && <p role="status">正在读取书稿…</p>}
          {importError && (
            <p className="danger" role="alert">
              {importError}
            </p>
          )}
        </Dialog>
      )}
      {edit !== undefined && (
        <BookInfo
          initial={edit ?? undefined}
          close={() => setEdit(undefined)}
          submit={async (data, path, name) => {
            if (edit) {
              Object.assign(edit, data, { modified: Date.now() });
              const { limit } = workflow(edit);
              edit.step = Math.min(edit.step, limit);
              if (limit < 4) edit.done = false;
              save(edit);
            } else {
              const b = book(data.title, data.genre, 3);
              b.tags = data.tags;
              if (desktop) await createFolder(b, path, name);
              lib.books.unshift(b);
              go(0);
              open(b);
            }
            setEdit(undefined);
          }}
        />
      )}
      {request && (
        <Assistant
          lib={lib}
          req={request}
          settings={() => setPrefs(true)}
          close={() => setRequest(undefined)}
        />
      )}
      {prefs && (
        <Preferences
          lib={lib}
          book={active ?? edit ?? undefined}
          initial={request || modelSetup ? 1 : 0}
          close={() => {
            setModelSetup(false);
            setPrefs(false);
          }}
          save={() => {
            save();
            flush();
          }}
        />
      )}
      {loading && (
        <div className="loading-book" role="status" aria-label="正在读取书稿" />
      )}
      {msg && <div className="toast">{msg}</div>}
      {issue && (
        <div className="toast">
          {issue === "conflict"
            ? "其他窗口已修改书库，请先备份当前书稿再重新打开。"
            : "本地保存失败，请检查存储空间并导出备份。"}
          {active && <button onClick={() => backup(active)}>导出备份</button>}
        </div>
      )}
    </AIProviders>
  );
}
function AIProviders({
  queue,
  ask,
  children,
}: {
  queue: GenerationQueue;
  ask: (request: Request) => void;
  children: ReactNode;
}) {
  return (
    <GenerationContext.Provider value={queue}>
      <AskAI.Provider value={ask}>{children}</AskAI.Provider>
    </GenerationContext.Provider>
  );
}
function Brand() {
  return (
    <div className="brand">
      <img src="./feather.svg" alt="" />
      星程写作
    </div>
  );
}
function position(b: Book) {
  const { v, c } = current(b);
  const step = resumeStep(b);
  return b.done && step === 4
    ? "全书已完结"
    : step === 3 && c
      ? label(b.volumes.indexOf(v), "卷", v.title) +
        "　 /　 " +
        label(chapters(b).indexOf(c), "章", c.title)
      : "当前阶段 · " + steps[step];
}
function Stats({ lib, books }: { lib: Library; books: Book[] }) {
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return day(d);
  });
  const peak = Math.max(1, ...week.map((k) => lib.log[k] || 0));
  return (
    <>
      <div className="books">
        {[
          ["作品总数", books.length],
          ["正文总字数", books.reduce((n, b) => n + words(b), 0)],
          ["写作天数", Object.values(lib.log).filter(Boolean).length],
        ].map(([label, n]) => (
          <article className="book stat" key={label}>
            {label}
            <h1>{fmt(+n)}</h1>
          </article>
        ))}
      </div>
      <article className="book stat">
        <h3>近七天新增字数</h3>
        <div className="bars">
          {week.map((k) => (
            <div key={k}>
              {fmt(lib.log[k] || 0)}
              <i
                style={{
                  height: Math.max(2, ((lib.log[k] || 0) / peak) * 180),
                }}
              />
              {k.slice(5)}
            </div>
          ))}
        </div>
      </article>
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
Promise.all([loadLibrary(), loadPagekin()])
  .then(([stored]) => {
    revision = stored?.revision ?? "";
    const lib = stored?.lib ?? examples();
    lib.books.forEach(migrateBook);
    if (lib.ai)
      for (const scope of [lib.ai.global, ...Object.values(lib.ai.books)])
        for (const tpl of Object.values(scope.templates))
          if (tpl)
            tpl.guidance = tpl.guidance.replace(
              /\{\{\s*arc\s*\}\}/g,
              "{{volume}}",
            );
    root.render(<App lib={lib} />);
  })
  .catch(() =>
    root.render(
      <p>
        {desktop
          ? "无法读取本地书库，请检查 %LOCALAPPDATA%\\com.waterha.xincheng\\library.json 文件及文件夹权限，原文件未被覆盖。"
          : "无法读取本地书库，请允许浏览器使用 IndexedDB 后刷新。"}
      </p>,
    ),
  );
