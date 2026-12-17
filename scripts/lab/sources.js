import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

export const sources = {
  proxy: [
    "Bala-vikram8/Agent-Eval-Proxy",
    "3fc93fb809e800836f3920976637edd1d0444beb",
  ],
  harness: [
    "google-research/harness2",
    "6868817518876de8fd170c6a8354daca273b6191",
  ],
  miro: ["666ghj/MiroFish", "7657031ac01184afe2cb220f5ee3545573b5e843"],
};
export const root = resolve(process.env.DD_LAB_HOME || ".denial-lab");
export function checkSources(install = false) {
  for (const [key, [repo, rev]] of Object.entries(sources)) {
    const dir = resolve(root, key);
    if (install && !existsSync(dir)) {
      mkdirSync(root, { recursive: true, mode: 0o700 });
      const url = "https://github.com/" + repo + ".git";
      execFileSync(
        "git",
        ["clone", "--no-tags", "--depth=1", "--no-checkout", url, dir],
        { stdio: "inherit" },
      );
      execFileSync("git", ["fetch", "--depth=1", "origin", rev], {
        cwd: dir,
        stdio: "inherit",
      });
      execFileSync("git", ["checkout", "--detach", rev], {
        cwd: dir,
        stdio: "inherit",
      });
    }
    const git = (...args) =>
      execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
    if (
      !existsSync(resolve(dir, ".git")) ||
      git("rev-parse", "HEAD") !== rev ||
      git("status", "--porcelain", "--untracked-files=all") ||
      existsSync(resolve(dir, ".env")) ||
      existsSync(resolve(dir, "backend/.env"))
    )
      throw Error("Use a clean, pinned lab checkout for " + repo);
  }
}
