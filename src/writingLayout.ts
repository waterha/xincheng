// Insert paragraph breaks only at sentence boundaries. Existing words, quotes,
// headings, lists and code stay intact. This does not invent story content.
export function formatWritingText(raw: string) {
  let fenced = false;
  return raw
    .replace(/\r\n?/g, "\n")
    .trim()
    .split("\n")
    .map((line) => {
      if (/^\s*```/.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (
        fenced ||
        line.length < 260 ||
        /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)、]\s|\|)/.test(line)
      )
        return line;
      const quotes: string[] = [];
      const pairs: Record<string, string> = {
        "“": "”",
        "‘": "’",
        "「": "」",
        "『": "』",
      };
      const paragraphs: string[] = [];
      let start = 0;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (pairs[char]) quotes.push(pairs[char]);
        else if (char === quotes.at(-1)) quotes.pop();
        const ending =
          /[。！？]/.test(char) ||
          (/[”’」』]/.test(char) && /[。！？]/.test(line[i - 1] ?? ""));
        if (
          !quotes.length &&
          ending &&
          i - start + 1 >= 180 &&
          i < line.length - 1
        ) {
          paragraphs.push(line.slice(start, i + 1));
          start = i + 1;
        }
      }
      paragraphs.push(line.slice(start));
      return paragraphs.join("\n\n");
    })
    .join("\n");
}

export function layoutGuidance(
  task: string,
  short?: number,
  characterKey?: string,
) {
  if (
    short ||
    task === "characterScan" ||
    (task === "character" &&
      ["title", "role", "gender", "age"].includes(characterKey ?? ""))
  )
    return "";
  const paragraphs =
    "作者明确指定排版方式时优先按其要求处理。默认按语义分段，段落之间空一行，每段聚焦一件事。避免把整篇内容挤成一个长段落，不用 Markdown 表格或代码围栏包住普通创作内容。";
  if (task === "draft" || task === "revise")
    return (
      paragraphs +
      "小说正文按场景、动作与叙述节奏自然分段，每段通常约100至250字，对话换人另起一段。不要添加大纲式小标题、要点列表或排版说明。"
    );
  if (task === "blurb")
    return paragraphs + "作品简介使用2至3个自然段，不加小标题或列表。";
  if (task === "volume" || task === "volumeBatch")
    return (
      paragraphs +
      "卷大纲用中文小标题组织开局与目标、冲突推进、关键转折、高潮与收束、卷末状态和未解线索，每个部分写具体剧情。小标题单独一行，使用 Markdown 的 ## 标题 格式。" +
      (task === "volumeBatch"
        ? "仍只返回指定的 JSON 数组，小标题和段落都放在 summary 字符串里，换行用合法 JSON 转义 \\n，禁止在字符串内写未转义的换行。"
        : "")
    );
  if (task === "batch" || task === "blueprint")
    return (
      paragraphs +
      "章纲按本章目标、剧情推进、转折与结尾悬念分段，较长章纲可用中文小标题和有序列表。" +
      (task === "batch"
        ? "仍只返回指定 JSON 数组，段落放在 summary 字符串中，用 JSON 转义 \\n 表示换行。"
        : "")
    );
  if (task === "character")
    return (
      paragraphs +
      "角色的长字段按经历或主题分段，关系网每行一位。整卡仍只返回指定 JSON 对象，字段内部的换行必须使用 JSON 转义 \\n。姓名、身份、性别、年龄保持单行。"
    );
  if (["review", "memo", "ending"].includes(task))
    return (
      paragraphs +
      "用中文小标题分组，具体事项使用简短编号列表，每条单独一行，不要把所有检查项、人物状态或伏笔挤在同一段。"
    );
  return (
    paragraphs +
    "设定和笔记按主题使用中文小标题，规则与条目可以用列表，每个标题与列表项单独一行。"
  );
}
