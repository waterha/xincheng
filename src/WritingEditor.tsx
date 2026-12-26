import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { Eye, PenLine } from "lucide-react";
import { formatWritingText } from "./writingLayout";

function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g)
    .map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : part.startsWith("`") && part.endsWith("`") ? (
        <code key={i}>{part.slice(1, -1)}</code>
      ) : (
        part
      ),
    );
}
export function FormattedText({
  text,
  className = "",
  style,
}: {
  text: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const lines = formatWritingText(text).split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i]))
        code.push(lines[i++]);
      i++;
      blocks.push(
        <pre key={blocks.length}>
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    const heading =
      line.match(/^\s*#{1,6}\s+(.+)$/) ??
      line.match(/^\s*(?:【(.+)】|\*\*(.+)\*\*)\s*$/);
    if (heading) {
      blocks.push(
        <h3 key={blocks.length}>{inline(heading[1] ?? heading[2])}</h3>,
      );
      i++;
      continue;
    }
    const list = line.match(/^\s*(?:([-*+])\s+|(\d+)[.)、]\s+)(.*)$/);
    if (list) {
      const ordered = !!list[2];
      const items: ReactNode[] = [];
      const start = Number(list[2] ?? 1);
      while (i < lines.length) {
        const item = lines[i].match(/^\s*(?:([-*+])\s+|(\d+)[.)、]\s+)(.*)$/);
        if (!item || !!item[2] !== ordered) break;
        items.push(<li key={items.length}>{inline(item[3])}</li>);
        i++;
      }
      blocks.push(
        ordered ? (
          <ol key={blocks.length} start={start}>
            {items}
          </ol>
        ) : (
          <ul key={blocks.length}>{items}</ul>
        ),
      );
      continue;
    }
    const paragraph: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)、]\s|```|【.+】\s*$|\*\*.+\*\*\s*$)/.test(
        lines[i],
      )
    )
      paragraph.push(lines[i++]);
    blocks.push(<p key={blocks.length}>{inline(paragraph.join("\n"))}</p>);
  }
  return (
    <div className={"formattedText " + className} style={style}>
      {blocks}
    </div>
  );
}

type Props = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange"
> & {
  value: string;
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  defaultPreview?: boolean;
};
export function WritingEditor({
  value,
  onChange,
  defaultPreview = true,
  ...props
}: Props) {
  const [preview, setPreview] = useState(defaultPreview && !!value.trim());
  const typed = useRef(false);
  const previous = useRef(value);
  const textarea = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (previous.current !== value && !typed.current && value.trim())
      setPreview(true);
    previous.current = value;
    typed.current = false;
  }, [value]);
  return (
    <div
      className={
        "writingEditor" + (props.className === "body" ? " bodyEditor" : "")
      }
    >
      <div
        className="editorModes"
        role="group"
        aria-label={`${props["aria-label"] ?? "内容"}显示模式`}
      >
        <button
          type="button"
          aria-pressed={!preview}
          onClick={() => {
            setPreview(false);
            requestAnimationFrame(() => textarea.current?.focus());
          }}
        >
          <PenLine />
          编辑
        </button>
        <button
          type="button"
          aria-pressed={preview}
          disabled={!value.trim()}
          onClick={() => setPreview(true)}
        >
          <Eye />
          排版预览
        </button>
      </div>
      <textarea
        {...props}
        ref={textarea}
        value={value}
        hidden={preview}
        onChange={(event) => {
          typed.current = true;
          onChange(event);
        }}
      />
      {preview && (
        <FormattedText
          text={value}
          style={props.style}
          className="editorPreview"
        />
      )}
    </div>
  );
}
