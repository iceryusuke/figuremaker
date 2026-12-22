# FigureMaker: product specification

What FigureMaker does and what it is good for, written for people who use it. For setup and development see the [README](../README.md).

## 1. In one sentence

**FigureMaker arranges several images into one clean figure and exports it.**

- It runs in the browser, with nothing to install.
- Images never leave your computer.
- Grayscale images (CT, MRI) and color images (clinical photos, endoscopy) can sit in the same figure.
- Arrows and frames keep their place on the image when you move it, zoom it or change the layout.

It does not replace PowerPoint or Keynote. It makes the image you paste into a slide or a manuscript, in as few steps as possible.

## 2. When it helps

- You need a figure with panels A, B, C ... for a paper.
- You want several images neatly aligned for a talk.
- You want to combine scans with intraoperative or endoscopic photos.
- You want to point at a lesion, or cover part of an image with a bar.
- You work where images must not be sent anywhere.

It is the wrong tool for finishing a whole slide deck or manuscript, for multi-page documents, and for retouching or free-form cropping.

## 3. Features

### Layouts

A figure holds 1 to 9 panels. Each count offers its own layouts.

| Panels | Layouts |
| --- | --- |
| 1 | `1:1`, `4:3`, `3:4` |
| 2 | side by side, stacked, either one as a square figure, side by side with 3:4 panels |
| 3 | side by side, stacked, one large panel with two small ones (left, right, top or bottom) |
| 4 | 2 × 2, four across, four down; 2 × 2 and four across also with 3:4 panels |
| 5 | one large panel with four small ones (left or right), five across, 2 + 3 and 3 + 2 equal squares |
| 6 | 2 × 3 and 3 × 2 grids; four squares with two wide panels below or above, the wide ones 2:1 or 4:3 |
| 7 | 4 + 3 and 3 + 4 equal squares; four squares above three larger panels (figure close to the golden ratio, or lower panels 4:3) |
| 8 | 2 × 4 and 4 × 2 grids; four squares, two 2:1 panels and two 3:2 panels in three rows |
| 9 | 3 × 3 |

In the three-row layout for 8 panels, the 2:1 and 3:2 ratios are exact when the panel gap is 0. A wider gap makes those panels slightly wider.

If you lower the image count, the images that no longer fit are kept and come back when you raise it again.

### Adding images

- Use **+ Add images**, drag and drop, or paste. Dropping onto a panel puts the image in that panel.
- Double-click a selected panel to replace its image.
- If you add more images than there are empty panels, the rest are not loaded and a notice says how many.
- JPEG, PNG and single-image TIFF files can be read. TIFF is converted inside the browser.

### Position and appearance

- Drag to move an image. Zoom with the mouse wheel or the vertical slider; zooming is centered on the panel.
- Correct a tilt from −90° to +90° with the slider below the panel. Corners the image no longer covers show the background color.
- **Sync** copies the position, zoom and tilt of one panel to the other standard-size panels. Turning it on aligns them to the selected panel, and later changes go to all of them. Larger panels are left alone, on the assumption that they hold a different kind of image.
- Switch each panel between **Gray** and **Color**.
- The `↺` button of a panel restores its zoom, position, tilt and color mode to the as-imported state. Annotations are kept.
- The **View** slider above the preview changes only what you see on screen, not the output.

### Reordering panels

Drag a row in the panel list. Drop it between two rows to insert it there, or on the middle of a row to swap the two. Mark several rows with the numbered circles to move them together. The preview shows the result before you let go, and `Esc` cancels. Zoom, position, tilt and annotations travel with the panel; the labels A, B, C ... belong to the position.

**Restore the loaded order** puts every panel back where it was first loaded.

### Annotations

| Annotation | Use | Adjustable |
| --- | --- | --- |
| Arrowhead | point at a finding | direction, size, color |
| Arrow | point with a line | direction, length, head, color, solid or dashed |
| Bar | cover part of the image | direction, length, width, color |
| Frame | mark an area | ellipse or rectangle, size, proportions, stroke width, solid or dashed, color |
| Asterisk | mark a structure | direction, size, color |

- Move, rotate, resize and duplicate annotations directly on the preview.
- Drag an annotation onto another panel to move it there. Its size and direction on screen stay the same.
- Change the type of an annotation without losing its position.
- Annotations follow the image when it is moved, zoomed or tilted, and when the layout changes.

### Labels and finish

- Panel labels A, B, C ... are off by default. A single-panel figure can use any letter from A to Z.
- Choose the font, color, size and position. Click a label on the preview to change the color of that label only.
- All labels have the same size, even when panels differ in size.
- Set the panel gap and a black or white background. Black is the usual choice for CT and MRI.

### Export

- **PNG** (lossless) or **JPEG** (quality 95%), with the output DPI written into the file.
- Enter the print width in mm and FigureMaker computes the pixels needed at the chosen DPI.
- Where the browser supports it, you choose the folder and file name. Otherwise the file goes to your downloads.
- **Copy to Clipboard** puts a PNG on the clipboard to paste into PowerPoint or Keynote. Clipboard images carry no DPI, so the program you paste into decides the size. Export a file when the print size matters.
- A panel whose image is enlarged in the output shows its **effective DPI**: how much detail it really has at that size.

### Other

- Undo and redo; delete, nudge and duplicate from the keyboard.
- English and Japanese interface. The first visit follows the browser language, and your choice is remembered.

## 4. Typical workflow

1. Choose the image count.
2. Choose a layout.
3. Add the images.
4. Click a panel, drag to position the image, scroll to zoom.
5. Switch panels between Gray and Color where needed.
6. Add annotations where needed.
7. Set labels, gap and background.
8. Export the figure, or copy it to the clipboard.

No account or setup is needed.

## 5. Privacy

- Images are never sent to a server. Everything runs in the browser on your computer.
- The tool does not store images or projects. Closing the page discards them.
- The only thing it stores is the chosen interface language, in the browser's local storage. (If you turn on the troubleshooting log by adding `?debug=1` to the address, that log is kept there too. It is off by default.)

Consent and de-identification remain your responsibility. FigureMaker does not detect names, IDs or dates burned into an image.

## 6. Requirements

- A Chromium-based browser (Chrome, Edge, Brave ...; version 88 or later) or Safari.
- A desktop or laptop computer with a mouse or trackpad is assumed.

## 7. Current limits

- Output is PNG or JPEG. TIFF and CMYK output are not supported.
- TIFF input covers single-image, strip-based files in 8 / 16-bit gray or RGB, uncompressed or with PackBits or LZW compression. Deflate (ZIP) and JPEG compression, planar files and tiled files are not supported.
- Projects cannot be saved and reopened.
- There is no retouching and no free-form cropping.

Check the final figure against the journal's requirements before you submit it.

## 8. Goal

FigureMaker does not try to be a full image editor. Its purpose is to make one sequence as short as possible: **place the images, adjust position and zoom, export.**
