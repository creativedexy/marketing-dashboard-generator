import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const brandId = process.argv[2];
const displayName = process.argv[3];

if (!brandId || !displayName) {
  console.error("Usage: npm run brand:new -- <brand-id> \"<Display Name>\"");
  process.exit(1);
}

const cwd = process.cwd();
const templatePath = path.join(cwd, "brand-workspaces", "_template", "workspace.template.json");
const contentDimensionsTemplatePath = path.join(
  cwd,
  "brand-workspaces",
  "_template",
  "content-dimensions.template.json",
);
const destinationDir = path.join(cwd, "brand-workspaces", brandId);
const destinationPath = path.join(destinationDir, "workspace.json");
const contentDimensionsPath = path.join(destinationDir, "content-dimensions.json");

await fs.mkdir(destinationDir, { recursive: false });

const template = JSON.parse(await fs.readFile(templatePath, "utf8"));
template.brandId = brandId;
template.displayName = displayName;
template.outputDir = `./outputs/${brandId}`;

const workspace = JSON.stringify(template, null, 2);
await fs.writeFile(destinationPath, `${workspace}\n`);
await fs.copyFile(contentDimensionsTemplatePath, contentDimensionsPath);

console.log(
  JSON.stringify(
    {
      brandId,
      displayName,
      workspacePath: destinationPath,
      contentDimensionsPath,
      nextStep: `Edit source paths, taxonomy, and optional content dimensions, then run: npm.cmd run workspace:generate -- ./brand-workspaces/${brandId}/workspace.json`,
    },
    null,
    2,
  ),
);
