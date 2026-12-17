import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { checkSources, root } from "./sources.js";
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });
checkSources(true);
const env = resolve(root, "venv");
run("uv", ["venv", "--allow-existing", "--python", "3.12", env]);
run("uv", [
  "pip",
  "install",
  "--only-binary",
  ":all:",
  "--python",
  resolve(env, "bin/python"),
  "-r",
  "scripts/lab/native/requirements.txt",
]);
run("npm", [
  "ci",
  "--ignore-scripts",
  "--no-fund",
  "--no-audit",
  "--prefix",
  "scripts/lab/native",
]);
