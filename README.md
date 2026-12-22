# FigureMaker

Arrange several images into one multi-panel figure, right in your browser, and export it for a paper or a slide.

- **Nothing to install.** Open a page, drop your images in, export.
- **Your images stay on your computer.** All processing happens inside the browser tab. Nothing is uploaded, and images and projects are not saved anywhere by the tool.
- **Annotations stay where you put them.** Move, zoom or tilt an image, or switch the layout, and the arrows follow the image.

FigureMaker was built for medical figures (CT / MRI slices next to clinical photos), but it works for any set of images. It is not a slide editor or a photo editor: it covers the one step before that, making the image you paste in.

## Try it

- **Online:** open the GitHub Pages link in the *About* box of this repository.
- **Offline:** download the repository (*Code → Download ZIP*), unzip it, and open `index.html`. Keep `index.html` and the `src/` folder together. No server is needed.

## What it does

- **Layouts for 1 to 9 panels**, including grids, 3:4 portrait panels, and mixed layouts such as four squares above two wide panels
- **Drag, zoom and tilt** each panel; **Sync** applies the same position, zoom and tilt to the other standard-size panels (handy for adjacent slices)
- **Gray or color per panel**, so scans and photos can share a figure
- **Annotations:** arrowheads, arrows (solid or dashed), masking bars, ellipse / rectangle frames, asterisks
- **Panel labels** (A, B, C ...) with font, size, position and color; the color can be set per panel
- **Reorder panels** by dragging rows in the panel list, with a live preview of the result
- **Export PNG or JPEG** at 300 / 600 / 1200 dpi (written into the file), sized from the print width in mm, or **copy to the clipboard** and paste into PowerPoint or Keynote
- **Effective DPI warning** when an image is enlarged beyond the detail it carries
- **Undo / redo**, keyboard nudging, English and Japanese interface

Reads JPEG, PNG and single-image TIFF. See the [product specification](docs/product_spec.md) for the details and current limits.

## How to use it

1. Choose the image count and a layout.
2. Add images: the **+ Add images** button, drag and drop, or paste.
3. Click a panel to select it. Drag to move the image, scroll to zoom, and use the slider below the panel to correct a tilt.
4. Add annotations and adjust them directly on the preview.
5. Set labels, panel gap and background under **Display**.
6. Click **Export PNG**, or **Copy to Clipboard**.

| Keys | Action |
| --- | --- |
| `Cmd/Ctrl + Z` | Undo |
| `Shift + Cmd/Ctrl + Z`, `Ctrl + Y` | Redo |
| `Cmd/Ctrl + D` | Duplicate the selected annotation |
| `Delete` / `Backspace` | Delete the selected annotation or panel |
| Arrow keys (`Shift` for larger steps) | Nudge the selected annotation or panel |

## Browsers

Chromium-based browsers (Chrome, Edge, Brave ...) are the main target, and Safari is supported. The code avoids features newer than Chrome 88, because some of the machines it has to run on never update. Choosing where to save the file needs a browser with the File System Access API; elsewhere the export goes to your downloads folder.

## Before you use patient images

You are responsible for consent and de-identification. The masking bar is painted into the exported image, but FigureMaker does not look for names, IDs or dates burned into an image: check for them yourself. It is a figure-making tool, not a medical device, and is not meant for diagnosis.

## Development

The app is plain HTML, CSS and JavaScript with no build step and no runtime dependencies. Edit a file and reload the page. Node.js 20 or later is needed for the checks only.

```sh
npm install
npm test
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests for the logic that needs no browser |
| `npm run check` | Static checks (syntax, files loaded by `index.html`, Chrome 88 compatibility, matching translation keys), then the unit tests |
| `npm run setup` | Installs the dependencies and the Playwright Chromium browser for the smoke tests |
| `npm run smoke` | Drives the app in a real browser. Also needs [uv](https://docs.astral.sh/uv/), which runs the Python script that draws the synthetic test images |
| `npm run dist` | Copies `index.html` and `src/` to `dist/` |

```text
index.html           page markup and script loading order
src/app.js           wiring, application state, initialization
src/app/             small helpers for app.js (events, history, snapshots ...)
src/core/            pure logic: layouts, panel geometry, reordering, undo history
src/features/        import, annotation, export, translations
src/ui/              preview, sidebar, pointer interaction, styles
src/runtime_bridge.js  everything that depends on the browser (files, clipboard, saving)
tests/               unit tests (Node's built-in test runner)
scripts/             checks and browser smoke tests
```

The scripts are classic `<script>` files that share `window.*` namespaces, so the order in `index.html` matters.

Bug reports and ideas are welcome as issues. Please do not attach patient images; describe the problem, or reproduce it with a synthetic image.

## License

[MIT](LICENSE)
