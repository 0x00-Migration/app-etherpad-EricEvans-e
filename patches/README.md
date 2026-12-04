# Etherpad runtime patches

`scripts/prepare-etherpad.mjs` applies these files to the production deployment in filename order. `upstream/etherpad` remains pinned at v3.3.22.

| Patch | Purpose |
| --- | --- |
| `0001-appdata-plugin-state.patch` | Store plugin packages, links and the manifest under `ACDE_APP_DATA`. |
| `0002-appdata-minify-cache.patch` | Resolve static inputs in the runtime tree and create the JS cache directory under application data. |
| `0003-load-server-as-module.patch` | Load the Etherpad server through the adapter's TypeScript module loader. |
| `0004-dopame-editor-api.patch` | Register the editor routes with the upstream Express server. |
| `0005-skip-pnpm-probe.patch` | Skip the informational pnpm probe in the packaged backend. |
| `0006-shared-service-socket.patch` | Bind the shared Dopame OS worker to its private Unix socket and support the embedded preview gateway. |
| `0007-html-attributed-text.patch` | Convert editor HTML to attributed text for merging revisions, preserving typed whitespace. |
| `0008-editor-empty-list-items.patch` | Preserve empty list items and the original spaces in the editable Pad and Timeslider preview. |
| `0009-embed-chinese-pdf-fonts.patch` | Use bundled Noto Sans SC in native PDF exports of Chinese text and retain inline separators. |
| `0010-record-dopame-save-checkpoints.patch` | Record Dopame save IDs and checkpoint positions with revisions so a retried save can resume. |
