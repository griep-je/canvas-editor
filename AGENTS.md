# Project instructions

- This project is a cross-platform visual website editor with an optional Electron desktop shell.
- For project tasks, use multiple subagents for independent design, implementation review, or research. Do not have agents edit the same files concurrently; keep edits in the primary agent unless parallel ownership is explicit.
- Keep the browser version usable without a build step. Framework source files are edited as text; do not claim React, Vue, Svelte, or other framework previews run without a matching dev server or bundler.
- Keep desktop file access behind the narrow Electron preload bridge. Never expose Node.js `fs`, `ipcRenderer`, or arbitrary absolute paths to the renderer.
- Save edits to an opened project only after an explicit user click. Keep browser fallback downloads available.
- Store project decisions and milestone progress in the user's Obsidian vault `kluisje`, in `Canvas - Visuele webeditor.md`, when continuing this project.
- Keep generated files, dependencies, and packaged releases out of Git.
