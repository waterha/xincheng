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
      "卷大纲只用本卷定位、主线走向、关键转折、卷末状态与承接四个中文小标题，每部分用概括性段落交代走向，不逐场景列清单。小标题单独一行，使用 Markdown 的 ## 标题 格式。" +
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

export function outlineScope(task: string) {
  if (task === "volume" || task === "volumeBatch")
    return "本任务只写卷级剧情走向，作用是引导一整卷的故事方向。明确本卷目标和核心矛盾，用3至5个宏观阶段或重要事件串起主线，写出人物关系或局势的主要变化，以及卷末状态与下一卷的承接。只选择对整卷方向有影响的转折，不逐章安排，不展开具体场景、对白、动作步骤、每次规则判定或每章悬念。细节留给第三步章节规划。已有章节资料仅用于核对方向与衔接，不要照抄为详细事件清单。直接写确定的故事走向，避免空泛的主题口号、写作方法或建议。使用的 Skill 和模板须服从此任务范围。";
  if (task === "blueprint" || task === "batch")
    return "本任务是第三步章节规划，要将卷级剧情走向展开成可供正文写作的章节大纲。卷纲只提供主线目标、重要转折与卷末方向，章内事件、场景、人物行动和悬念在本阶段设计，不能因为卷纲未写细节就只给概述。保持作者已确定的方向与事实一致。";
  return "";
}
