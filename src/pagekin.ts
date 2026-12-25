import type { Skill, Stage } from "./writing.ts";

type Entry = {
  metadata: {
    name: string;
    displayName: string;
    description: string;
    version?: string;
  };
  displayNameEn: string;
  descriptionEn: string;
  stage: "planning" | "drafting" | "review" | "refinement";
  localizedContent: Record<"zh-CN" | "en-US", string>;
};
export type PagekinSkill = Skill & { description: string; stage: Stage };
const stageMap: Record<Entry["stage"], Stage> = {
  planning: "plan",
  drafting: "draft",
  review: "review",
  refinement: "revise",
};
export type Pair = { zh: PagekinSkill; en: PagekinSkill };
export const pagekin: Pair[] = [];
export const pagekinOptions: PagekinSkill[] = [];

export function installPack(pack: { skills: Entry[] }) {
  const ids = new Set<string>();
  const pairs = pack.skills.map((entry) => {
    const { metadata, localizedContent } = entry;
    const stage = stageMap[entry.stage];
    const id = "pagekin:" + metadata.name;
    if (!stage || !metadata.name || ids.has(id))
      throw Error("Pagekin Skill 标识或阶段无效");
    ids.add(id);
    const zh = {
      id,
      stage,
      name: metadata.displayName,
      description: metadata.description,
      content: localizedContent["zh-CN"],
    };
    const en = {
      id: id + ":en",
      stage,
      name: entry.displayNameEn,
      description: entry.descriptionEn,
      content: localizedContent["en-US"],
    };
    for (const skill of [zh, en])
      if (
        !skill.name.trim() ||
        !skill.content.trim() ||
        !skill.description.trim()
      )
        throw Error("Pagekin Skill 内容不完整");
    return { zh, en };
  });
  pagekin.splice(0, pagekin.length, ...pairs);
  pagekinOptions.splice(
    0,
    pagekinOptions.length,
    ...pairs.flatMap((pair) => [pair.zh, pair.en]),
  );
}

export async function loadPagekin() {
  try {
    const response = await fetch("./pagekin/skills.json", {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error("读取 Pagekin Skill 失败");
    installPack(await response.json());
  } catch (error) {
    // The manuscript must remain accessible if the optional pack is missing.
    console.warn(error);
  }
}
