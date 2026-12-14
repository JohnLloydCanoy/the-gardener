import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const skillPath = resolve(here, "..", "skills", "the-gardener", "SKILL.md");

const targetIdx = process.argv.indexOf("--target");
const target = targetIdx !== -1 ? process.argv[targetIdx + 1] : "claude";

const raw = readFileSync(skillPath, "utf8");
const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, "").trim();

if (target === "antigravity") {
  process.stdout.write(
    JSON.stringify({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: body,
          },
        },
      ],
    }) + "\n"
  );
} else {
  process.stdout.write(body + "\n");
}
