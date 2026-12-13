THEME UPDATE: custom theme, dark/light, 7 presets
==================================================
1. Unzip at the repo root (it overwrites files under apps/frontend/).
2. node apply-theme-update.mjs      (patches package.json, .gitignore, globals.css; safe to re-run)
3. npm install                      (only if stylus is missing)
4. npm run dev                      (compiles styles, watches .styl, serves /theme/palette.styl)

Removed by this update (delete if they still exist):  nothing; files are overwritten in place.
optional-tests/ThemeSwitcher.test.tsx needs jsdom, @testing-library/react and @testing-library/user-event;
move it to apps/frontend/components/ if you have those.
