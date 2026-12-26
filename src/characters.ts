import { formatWritingText } from "./writingLayout.ts";
export const identities = [
  "主角",
  "配角",
  "反派",
  "导师",
  "伙伴",
  "对手",
  "龙套",
  "其他",
];
export const basicFields = ["title", "role", "gender", "age"] as const;
export const requiredFields = ["title", "role", "gender"] as const;
export const detailFields = [
  "appearance",
  "personality",
  "background",
  "abilities",
  "relationships",
  "growth",
  "notes",
] as const;
export const characterFields = [...basicFields, ...detailFields] as const;
export type CharacterKey = (typeof characterFields)[number];
export type ProfileData = Record<CharacterKey, string>;
export type Character = ProfileData & { id: string };
export const fieldNames: ProfileData = {
  title: "姓名",
  role: "身份",
  gender: "性别",
  age: "年龄",
  appearance: "外貌",
  personality: "性格",
  background: "背景",
  abilities: "能力",
  relationships: "关系网",
  growth: "成长轨迹",
  notes: "备注",
};
export const hints: ProfileData = {
  title: "角色姓名",
  role: "选择身份",
  gender: "性别",
  age: "例如 20 岁",
  appearance: "体貌特征、穿着和习惯性动作",
  personality: "处事方式、优点与弱点",
  background: "出身、过往经历，以及故事开始时的处境",
  abilities: "擅长的事、能力的限制和代价",
  relationships: "每行一位，例如陆云飞：竞争对手（权力斗争）",
  growth: "从最初的状态到关键转折与最终变化",
  notes:
    "补充写作细节。指定章节必须出现的内容请另起一行写【第N章必现】具体要求",
};
export function character(title = "", background = "", role = ""): Character {
  return {
    id: crypto.randomUUID(),
    title,
    role,
    gender: "",
    age: "",
    appearance: "",
    personality: "",
    background,
    abilities: "",
    relationships: "",
    growth: "",
    notes: "",
  };
}

// Keep the original ID when upgrading a library. Only backup imports assign new IDs.
export function migrateCharacter(
  x: Character & { summary?: string },
): Character {
  if (typeof x.title !== "string") throw Error("角色姓名格式错误");
  if (typeof x.summary === "string") {
    const background = [x.background, x.summary].filter(Boolean).join("\n\n");
    const upgraded = { ...character(), ...x, background };
    delete upgraded.summary;
    x = upgraded;
  }
  if (
    characterFields.some((key) => typeof x[key] !== "string") ||
    (x.role && !identities.includes(x.role))
  )
    throw Error("角色档案格式错误");
  if (!x.role.trim()) x.role = "其他";
  if (!x.gender.trim()) x.gender = "未说明";
  return x;
}
export const characterReady = (x: Character) =>
  !!x.title.trim() && !!x.role.trim() && !!x.gender.trim();

export function characterInfo(x: ProfileData) {
  return Object.fromEntries(
    characterFields
      .filter((k) => x[k].trim())
      .map((k) => [fieldNames[k], x[k]]),
  );
}
export function describeCharacter(x: ProfileData) {
  return Object.entries(characterInfo(x))
    .map(([label, value]) => label + "：" + value)
    .join("\n");
}

export type CharacterTarget = { index: number; key: CharacterKey | "all" };
export function characterFormat({ index, key }: CharacterTarget) {
  const who =
    index < 0
      ? "新增一位与已有角色不同的人物。"
      : "目标为角色列表中第 " + (index + 1) + " 位。";
  const roles = "身份只能从" + identities.join("、") + "中选择一个。";
  if (key !== "all")
    return (
      who +
      "结合该人物其他资料，只返回“" +
      fieldNames[key] +
      "”的值，不加字段名、引号或解释。" +
      (key === "role" ? roles : hints[key] + "。") +
      (basicFields.some((k) => k === key) ? "仅一行，最多80个字符。" : "")
    );
  return (
    who +
    "为同一个人生成完整档案，保留作者已确定的事实。姓名、身份、性别必须填写，其他字段可以留空。只输出一个 JSON 对象，不要额外字段或说明。" +
    roles +
    "姓名、身份、性别、年龄各用一行短文本。示例仅用于说明格式，不要照抄。关系网每行一位，用 JSON 换行符分隔。备注写具体的创作提醒，未经作者指定不要新增必现要求。字段格式如下\n" +
    JSON.stringify(
      Object.fromEntries(characterFields.map((k) => [fieldNames[k], hints[k]])),
    )
  );
}
export function parseIdentity(value: string) {
  const role = value.trim();
  if (!identities.includes(role))
    throw Error("身份需为以下选项之一　" + identities.join("、"));
  return role;
}
export function parseCharacter(raw: string): ProfileData {
  let data;
  try {
    data = JSON.parse(
      raw.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, ""),
    );
  } catch {
    throw Error("未收到完整的角色档案，请重新生成。");
  }
  const result = {} as ProfileData;
  for (const key of characterFields) {
    const field = fieldNames[key];
    let value = data?.[field] ?? data?.[key];
    if (key === "age" && typeof value === "number") value = String(value);
    if (value === undefined || value === null) value = "";
    if (typeof value !== "string") value = String(value);
    value = value.trim();
    if (["title", "role", "gender"].includes(key) && !value)
      throw Error("角色档案缺少有效的“" + field + "”，请重新生成。");
    if (
      basicFields.some((k) => k === key) &&
      (value.length > 80 || /[\r\n]/.test(value))
    )
      throw Error("“" + field + "”需要 80 字以内的单行文本。");
    result[key] =
      key === "role"
        ? parseIdentity(value)
        : basicFields.some((field) => field === key)
          ? value
          : formatWritingText(value);
  }
  return result;
}
