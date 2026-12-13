// Compiles styles/theme.styl (defaults, light + dark) to styles/generated/theme.css and
// publishes styles/palette.styl to public/theme/ so the browser can compile the custom theme
// from the very same source. Both outputs are git-ignored build artefacts.
//   node scripts/styles.mjs            one-off (used by predev / prebuild)
//   node scripts/styles.mjs --watch    rebuild on change (used by dev)
import { copyFileSync, mkdirSync, readFileSync, watch, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import stylus from "stylus";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const stylesDir = join(root, "styles");
const entry = join(stylesDir, "theme.styl");
const cssOut = join(stylesDir, "generated", "theme.css");
const paletteIn = join(stylesDir, "palette.styl");
const paletteOut = join(root, "public", "theme", "palette.styl");

function build() {
  return new Promise((resolveBuild, rejectBuild) => {
    stylus(readFileSync(entry, "utf8"))
      .set("filename", entry)
      .render((error, css) => {
        if (error) return rejectBuild(error);
        mkdirSync(dirname(cssOut), { recursive: true });
        writeFileSync(cssOut, css);
        mkdirSync(dirname(paletteOut), { recursive: true });
        copyFileSync(paletteIn, paletteOut);
        resolveBuild(css.length);
      });
  });
}

const run = async () => {
  try {
    const size = await build();
    console.log(`[styles] compiled theme.styl -> styles/generated/theme.css (${size} bytes)`);
    return true;
  } catch (error) {
    console.error(`[styles] ${error.message}`);
    return false;
  }
};

const ok = await run();
if (process.argv.includes("--watch")) {
  let timer;
  watch(stylesDir, { recursive: true }, (_event, file) => {
    if (!file || !file.endsWith(".styl")) return;
    clearTimeout(timer);
    timer = setTimeout(run, 80);
  });
  console.log("[styles] watching styles/*.styl");
} else if (!ok) {
  process.exit(1);
}
