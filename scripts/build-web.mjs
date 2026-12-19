import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
await mkdir("dist", { recursive: true });
for (const name of await readdir("public")) {
  if (!/\.(ts|json|css|html)$/.test(name)) continue;
  let src = await readFile("public/" + name, "utf8");
  if (name.endsWith(".ts")) src = stripTypeScriptTypes(src);
  if (/\.(ts|html)$/.test(name)) src = src.replace(/\.ts(["'])/g, ".js$1");
  await writeFile("dist/" + name.replace(/\.ts$/, ".js"), src);
}
