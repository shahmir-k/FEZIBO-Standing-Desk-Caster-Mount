# README model previews

These ASCII STL files are simplified copies embedded directly in the main README using GitHub's native `stl` code blocks. They are for interactive viewing only. Use the original [STL print files](../stl/) or [STEP files](../step/) for fabrication.

Both previews contain 1,200 triangles. The original files remain unchanged. The source hashes and simplification settings are recorded in [sources.json](sources.json).

To regenerate after exporting new model files, update `models/sources.json` to match the exports, then run from the repository root:

```sh
npm install --prefix /tmp/fezibo-readme-preview meshoptimizer@1.3.0 --no-audit --no-fund
node scripts/update-readme-previews.mjs /tmp/fezibo-readme-preview/node_modules/meshoptimizer
```

The script replaces only the block between the embedded-model preview markers. It keeps the README below its 380 KiB preview budget and does not alter the original STL or STEP files.
