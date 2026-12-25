import { copyFileSync, mkdirSync } from "node:fs";
if (process.platform !== "win32") throw Error("请在 Windows 上构建桌面版");
mkdirSync("release", { recursive: true });
const native = process.argv[2] === "native";
const binary = native
  ? "native/target/release/xincheng-native.exe"
  : "src-tauri/target/release/xincheng.exe";
const target = native ? "release/星程写作·原生版.exe" : "release/星程写作.exe";
copyFileSync(binary, target);
console.log("桌面版已生成，双击 " + target + " 运行。");
