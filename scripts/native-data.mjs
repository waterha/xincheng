// Share only the authoring data. The native app does not load JS or HTML.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { examples } from "../src/examples.ts";
import { groups, options, genreGuide } from "../src/genres.ts";
import { stages, tasks, builtin, variables, builtins } from "../src/writing.ts";
import { providers, protocols, suggestions } from "../src/api.ts";
import { installPack, pagekinOptions } from "../src/pagekin.ts";
import { steps, checks } from "../src/model.ts";
installPack(JSON.parse(readFileSync("public/pagekin/skills.json", "utf8")));
const entries = (obj) =>
  Object.entries(obj).map(([id, name]) => ({ id, name }));
const skills = [
  ...builtins,
  ...pagekinOptions.map((s) => ({
    ...s,
    name: s.name + " · Pagekin " + (s.id.endsWith(":en") ? "EN" : "中文"),
  })),
];
const catalog = {
  steps,
  checks,
  groups: entries(groups),
  options,
  tips: Object.fromEntries(
    options.genre.map((genre) => [genre, genreGuide({ genre })]),
  ),
  stages: entries(stages),
  tasks: Object.entries(tasks).map(([id, [name, stage]]) => ({
    id,
    name,
    stage,
    ...builtin(id),
  })),
  variables,
  skills,
  protocols: entries(protocols),
  providers: Object.entries(providers).map(([id, p]) => ({
    id,
    ...p,
    models: suggestions({ provider: id }),
  })),
};
mkdirSync("native/generated", { recursive: true });
for (const [file, data] of Object.entries({ catalog, examples: examples() }))
  writeFileSync("native/generated/" + file + ".json", JSON.stringify(data));
