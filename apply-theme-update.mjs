// Run once from the repo root:  node apply-theme-update.mjs
// Safe to re-run. Patches package.json, .gitignore and globals.css for the custom-theme update,
// and lists hard-coded light colours in globals.css that you may want to review for dark mode.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const fe = join("apps", "frontend");
const log = (msg) => console.log(msg);

function patchFile(path, fn) {
  if (!existsSync(path)) return log(`skip   ${path} (not found)`);
  const before = readFileSync(path, "utf8");
  const after = fn(before);
  if (after === before) return log(`ok     ${path} (already up to date)`);
  writeFileSync(path, after);
  log(`patched ${path}`);
}

// 1. package.json: the styles scripts now run scripts/styles.mjs (compiles + publishes palette.styl).
patchFile(join(fe, "package.json"), (text) => {
  const pkg = JSON.parse(text);
  pkg.scripts = pkg.scripts ?? {};
  pkg.scripts.styles = "node scripts/styles.mjs";
  pkg.scripts["styles:watch"] = "node scripts/styles.mjs --watch";
  return JSON.stringify(pkg, null, 2) + (text.endsWith("\n") ? "\n" : "");
});

// 2. .gitignore: generated CSS and the published palette copy never get committed.
patchFile(join(fe, ".gitignore"), (text) => {
  let out = text.endsWith("\n") ? text : text + "\n";
  for (const line of ["styles/generated/", "public/theme/"]) {
    if (!out.split(/\r?\n/).includes(line)) out += `${line}\n`;
  }
  return out;
});

// 3. globals.css: edit only inside the named rules.
function inRule(css, selector, fn) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|\\n)(${escaped}\\s*\\{)([^}]*)(\\})`);
  const match = css.match(re);
  if (!match) {
    log(`note   ${selector}: rule not found, check it by hand`);
    return css;
  }
  return css.replace(re, (_m, pre, open, body, close) => `${pre}${open}${fn(body)}${close}`);
}

patchFile(join(fe, "app", "globals.css"), (css) => {
  // Header band must stay dark in dark mode too (--band), instead of following --sk-ink (light there).
  css = inRule(css, ".profile-header", (b) =>
    b.replace(/background-color:\s*var\(--sk-ink\);/, "background-color: var(--band, var(--sk-ink));"),
  );
  // Text on the pastel accent must be dark in both modes.
  for (const selector of [".arena-chip--rank", ".error-state__icon"]) {
    css = inRule(css, selector, (b) =>
      b.replace(/color:\s*var\(--page\);/, "color: var(--on-acc, var(--page));"),
    );
  }
  return css;
});

// 4. Report hard-coded light colours that will not follow dark mode.
const cssPath = join(fe, "app", "globals.css");
if (existsSync(cssPath)) {
  const hits = readFileSync(cssPath, "utf8")
    .split(/\r?\n/)
    .map((line, i) => ({ line: line.trim(), n: i + 1 }))
    .filter(({ line }) => /#fff(fff)?\b|\bwhite\b|rgba?\(\s*255\s*,\s*255\s*,\s*255/i.test(line));
  if (hits.length) {
    log("\nHard-coded white/near-white in globals.css (review for dark mode; use var(--sk-card) / var(--page) where it is a surface):");
    for (const { line, n } of hits) log(`  line ${n}: ${line}`);
  }
}
log("\nDone. Next: npm install (if needed), then npm run dev.");
