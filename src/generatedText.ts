// Relays may put tagged process metadata into the final content string.
// Only remove explicit metadata wrappers or a leading English process summary.
// Ordinary English names, dialogue, code, and JSON must remain intact.
export function cleanGeneratedText(raw: string) {
  let text = raw
    .replace(
      /<(think|thinking|analysis|reasoning|thought)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
      "",
    )
    .trim();
  if (/<(?:think|thinking|analysis|reasoning|thought)\b[^>]*>/i.test(text))
    throw Error("模型未返回完整的最终内容，原内容已保留，请重试。");

  const metadataHeading =
    /^\*\*\s*(?:(?:Fleshed out|Planned|Designed|Outlined|Developed|Crafted|Structured|Refined|Expanded)\b[^*\r\n]*|(?:Thinking|Thoughts|Analysis|Reasoning|Planning)(?:\s+(?:summary|process))?)\s*\*\*/i;
  if (metadataHeading.test(text.replace(/\\\*/g, "*"))) {
    // Keep structured results intact when metadata precedes a JSON response.
    for (const match of text.matchAll(
      /(?:^|\n)[ \t]*(?:```(?:json)?[ \t]*\r?\n[ \t]*)?[\[{]/gi,
    )) {
      const candidate = text.slice(match.index).trim();
      try {
        JSON.parse(
          candidate.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""),
        );
        return candidate;
      } catch {
        /* This line is not the final structured result. */
      }
    }
    const chineseStart = text.search(/[\p{Script=Han}]/u);
    if (chineseStart < 0)
      throw Error(
        "模型仅返回了过程说明，未收到最终中文内容，原内容已保留，请重试。",
      );
    text = text.slice(chineseStart).trim();
  }
  if (!text) throw Error("未收到最终内容，原内容已保留，请重试。");
  return text;
}
