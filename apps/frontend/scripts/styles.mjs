// Compiles styles/theme.styl (defaults, light + dark) to styles/generated/theme.css,
// resolving every OKLCH palette recipe to a concrete #rrggbb hex at build time.
//   node scripts/styles.mjs            one-off (used by predev / prebuild)
//   node scripts/styles.mjs --watch    rebuild on change (used by dev)
import { mkdirSync, readFileSync, rmSync, watch, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import stylus from "stylus";
import { oklchToHex, resolveToneHex, rgbToOklchHue } from "../lib/oklch-math.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const stylesDir = join(root, "styles");
const entry = join(stylesDir, "theme.styl");
const cssOut = join(stylesDir, "generated", "theme.css");
const paletteJson = join(stylesDir, "palette.json");
const stalePublicTheme = join(root, "public", "theme");

function build() {
  const paletteSpec = JSON.parse(readFileSync(paletteJson, "utf8"));

  return new Promise((resolveBuild, rejectBuild) => {
    stylus(readFileSync(entry, "utf8"))
      .set("filename", entry)
      .define("paletteSpec", () => stylus.utils.coerceObject(paletteSpec, true))
      .define("resolveTone", (colorNode, offNode, lNode, cNode) => {
        const baseHue = rgbToOklchHue(colorNode.r, colorNode.g, colorNode.b);
        return new stylus.nodes.Literal(
          resolveToneHex(baseHue, offNode.val, lNode.val, cNode.val),
        );
      })
      .define("oklchHex", (lNode, cNode, hNode) =>
        new stylus.nodes.Literal(oklchToHex(lNode.val, cNode.val, hNode.val)),
      )
      .render((error, css) => {
        if (error) return rejectBuild(error);
        mkdirSync(dirname(cssOut), { recursive: true });
        writeFileSync(cssOut, css);
        // Clean up legacy published palette.styl if present from earlier builds.
        rmSync(stalePublicTheme, { recursive: true, force: true });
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
    if (!file || (!file.endsWith(".styl") && !file.endsWith(".json"))) return;
    clearTimeout(timer);
    timer = setTimeout(run, 80);
  });
  console.log("[styles] watching styles/*.styl and styles/palette.json");
} else if (!ok) {
  process.exit(1);
}
