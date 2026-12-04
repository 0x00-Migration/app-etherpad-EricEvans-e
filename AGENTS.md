# Repository notes

- Read [README.md](README.md) for build commands and the five contest acceptance steps. Read [docs/architecture.md](docs/architecture.md) for the implemented design and test coverage.
- Read [docs/competition-rules.md](docs/competition-rules.md) before changing the migration scope or claiming contest compliance.
- `upstream/etherpad` is a Git submodule pinned to Etherpad `v3.3.22`. Keep its checkout clean. Put Dopame changes in `patches/`, `adapter/`, `backend/` or `src/`.
- `bun run prepare:runtime` creates generated files under `public/`. Edit their source files and rerun the script instead of editing generated runtime files.
- The production runtime archive is platform-specific. Build the contest package on Linux x86-64. A Windows build is for the single-window preview.
- GitHub Actions pins acdev 1.2.3 and the matching official installer source. See `docs/architecture.md` for CI and both Dopame VM results, including the backend data directory issue in the 20261203 ISO.
- The GitHub Actions UI test covers one window. Verify multi-window synchronization and chat in the full Dopame OS desktop as described in the README.
- For editor input changes, verify both caret position and saved text in the Dopame VM. Include consecutive blank lines, Enter at and before a blank line, drag selection, vertical movement across a short line, and physical Space presses separated by autosaves.
- Keep general contest announcements and the FAQ index in the local competition notes directory outside the repository.
- Preserve the upstream Apache-2.0 license and source attribution when changing or updating Etherpad.
