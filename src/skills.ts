// Import text only. Do not follow arbitrary URLs or interpret executable resources.
const limit = 65536;
function inspect(text: string) {
  if (new TextEncoder().encode(text).length > limit || text.includes("\0"))
    throw Error("只支持合计不超过 64 KB 的文本 Skill");
  return text.trim();
}
export async function bundleSkill(
  source: string,
  read: (path: string) => Promise<string>,
  fallback = "自定义 Skill",
) {
  let content = inspect(source);
  const name =
    content
      .match(/^(?:displayName|name):\s*['"]?([^'"\r\n]+)/im)?.[1]
      ?.trim() ||
    content.match(/^#\s+(.+)/m)?.[1]?.trim() ||
    fallback;
  const seen = new Set<string>();
  for (const match of content.matchAll(
    /(?:^|[\s(`"'\[])(?:\.\/)?(references\/[\p{L}\p{N}_.\/-]+\.(?:md|txt|markdown))(?=[)\s`"'\]]|$)/giu,
  )) {
    const path = match[1];
    if (seen.has(path)) continue;
    if (seen.size >= 16 || path.split("/").some((p) => p.startsWith(".") || !p))
      throw Error("引用文件路径无效或超过 16 个文件");
    seen.add(path);
    content = inspect(content + "\n\n## " + path + "\n" + (await read(path)));
  }
  return { name, content };
}
export async function localSkill(files: File[]) {
  const main =
    files.find((f) => /^skill\.md$/i.test(f.name)) ??
    (files.length === 1 ? files[0] : undefined);
  if (!main || !/\.(md|txt|markdown)$/i.test(main.name))
    throw Error("请选择 SKILL.md 或包含它的文件夹");
  const prefix = main.webkitRelativePath.slice(0, -main.name.length);
  return bundleSkill(
    await main.text(),
    async (path) => {
      const file = files.find((f) => f.webkitRelativePath === prefix + path);
      if (!file) throw Error("缺少 " + path + "，请导入完整文件夹");
      return file.text();
    },
    main.name,
  );
}
export async function githubSkill(input: string) {
  const url = new URL(input);
  const [owner, repo, kind, branch, ...tail] = url.pathname.split("/").slice(1);
  const raw = url.hostname === "raw.githubusercontent.com";
  if (
    url.protocol !== "https:" ||
    (!raw && url.hostname !== "github.com") ||
    !owner ||
    !repo ||
    (!raw && kind && !["blob", "tree"].includes(kind))
  )
    throw Error("请提供 GitHub 仓库、目录或 SKILL.md 的公开地址");
  const path = raw ? [branch, ...tail].filter(Boolean) : tail.filter(Boolean);
  if (/^skill\.md$/i.test(path.at(-1) ?? "")) path.pop();
  const root =
    [
      "https://raw.githubusercontent.com",
      owner,
      repo,
      raw ? kind : branch || "HEAD",
      ...path,
    ].join("/") + "/";
  async function read(file: string) {
    const response = await fetch(root + file, {
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw Error("无法读取 " + file + "，请确认地址或改用本地导入");
    return response.text();
  }
  return bundleSkill(await read("SKILL.md"), read, repo);
}
