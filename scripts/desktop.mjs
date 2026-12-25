import { copyFileSync, mkdirSync } from "node:fs";
if (process.platform !== "win32") throw Error("请在 Windows 上构建桌面版");
mkdirSync("release", { recursive: true });
copyFileSync("src-tauri/target/release/xincheng.exe", "release/星程写作.exe");
console.log("桌面版已生成，双击 release/星程写作.exe 运行。");
