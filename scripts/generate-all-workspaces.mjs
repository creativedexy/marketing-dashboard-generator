import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";

const cwd = process.cwd();
const workspacesRoot = path.join(cwd, "brand-workspaces");
const entries = await fs.readdir(workspacesRoot, { withFileTypes: true });
const workspaceConfigs = entries
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
  .map((entry) => path.join(workspacesRoot, entry.name, "workspace.json"));

const generated = [];

for (const configPath of workspaceConfigs) {
  try {
    await fs.access(configPath);
  } catch {
    continue;
  }

  const result = spawnSync(process.execPath, ["./scripts/generate-brand-workspace.mjs", configPath], {
    cwd,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  generated.push(path.basename(path.dirname(configPath)));
}

console.log(JSON.stringify({ generated }, null, 2));
