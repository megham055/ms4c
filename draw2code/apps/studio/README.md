# apps/studio

![Cloud canvas](../../docs/images/canvas-step1.png)

TypeScript web app (React 19 + Vite 6). Step 1 ships the **cloud canvas**: a
maxGraph drawing surface with the official AWS, Azure and Google Cloud icon
sets, links between resources, freehand ink, and a multi-page "picture book"
for drawing an architecture as a series of plates. The semantic model review
and the ReactFlow workflow builder join this app in later steps.

## Run it standalone

```bash
# from the repo root, once
npx pnpm@9 install                 # or: corepack enable && pnpm install

cd apps/studio
pnpm icons                         # downloads the official icon sets (about 9 MB, once)
pnpm dev                           # http://127.0.0.1:5173
```

Node 20 or newer. The canvas works without icons, but the palette stays empty
until `pnpm icons` has run.

| Command          | What it does                                                         |
| ---------------- | -------------------------------------------------------------------- |
| `pnpm dev`       | Dev server with hot reload                                           |
| `pnpm build`     | Type check and production build into `dist/`                         |
| `pnpm preview`   | Serves the production build                                          |
| `pnpm test`      | Unit tests (Vitest + jsdom)                                          |
| `pnpm test:e2e`  | Browser smoke test against a running `pnpm dev` (uses installed Chrome) |
| `pnpm icons`     | Re-downloads AWS, Azure and Google Cloud icons                        |

## Using the canvas

- **Add resources**: drag an icon from the palette, or click it to drop it in the
  middle of the view. While dragging, the container it would land in is outlined
  green; another cloud's boundary is outlined red and the drop is refused. `Esc`
  cancels a drag. Palette dragging uses pointer events, so it works the same with
  mouse, pen and touch in every browser.
- **Move**: drag shapes on the canvas; dragging a resource into or out of a
  container nests or un-nests it, and moving a container moves its contents.
- **Provider boundaries and hybrid diagrams**: the check is purely geometric.
  A resource or container of one cloud cannot sit inside, or overlap, another
  cloud's container; anywhere else on the canvas is fine, so AWS and Azure (or
  GCP) boundaries can sit side by side. A new provider container is sized to fit
  beside other clouds' boundaries. Edits that would overlap are undone, the
  blocking boundary flashes red, and a note explains. Plain groups, text and ink
  can go anywhere.
- **Containers**: provider groups sit at the top of each palette tab. Select
  resources and use *Wrap in container* in the inspector to box them.
- **Link**: hover a resource and drag the blue arrow to another one, or press
  `L` and drag from resource to resource. The inspector sets route (square,
  straight, curved, elbow), line pattern, arrows, color and label.
- **Shapes**: the *Shapes* tab has square, rectangle, rounded, circle, ellipse,
  triangle, diamond, hexagon, cylinder, cloud and block arrows (right, left, up,
  down, double). Shapes belong to no cloud, so they can go anywhere, inside any
  provider's container too. They take labels, colors, borders and links like
  resources.
- **Your own icons**: on the *Shapes* tab, *Upload…* SVG, PNG, JPEG, WebP or GIF
  files, paste an image URL, drop image files on the palette or the canvas, or
  paste a copied image. SVGs are sanitized (no scripts, handlers or outside
  links); raster images are re-encoded at up to 256 px. Each icon is stored once
  in the series (`assets` in the JSON) and goes anywhere on the canvas. An icon
  still used on a plate cannot be removed from the list. A URL import needs a
  site that allows cross-origin reads; otherwise download and upload the file.
- **Properties (key-value pairs)**: right-click any resource, container, link,
  text or stroke and choose *Properties…* (or select it and press `Alt+Enter`).
  Type a key and a value per row; a fresh row appears as you type, `Enter`
  moves to the next row and `Ctrl+Enter` saves. Keys must be unique (case is
  ignored). Saved pairs show in the inspector and the hover tooltip, are saved
  with the series and its JSON file, and undo like any other edit. The same
  right-click menu has Rename, Duplicate, Copy, Front/Back and Delete; on empty
  canvas it offers Paste, Select all and Fit.
- **Arrows**: the toolbar's arrow buttons draw a single (`A`) or double (`D`)
  arrow: drag from start to end, hold Shift for 0/45/90 degrees. An end over a
  resource, shape, icon or text (or a container's border) attaches to it and
  follows it; elsewhere it stays where you let go. Arrows are straight by
  default and use the same inspector as links (route, line, arrows, color).
- **Freehand**: `P` pen, `M` highlighter, `E` eraser (strokes only), `T` text.
  Strokes are real cells: select, move, resize, recolor and undo them.
- **Picture book**: the strip at the bottom holds the series. *Next plate*
  copies the current picture so the next one can evolve it; *Blank* starts
  fresh; drag plates to reorder, double-click a title to rename, add a caption
  in the inspector. *Present* (or `F5`) plays the series full screen.
- **Files**: the book autosaves in the browser. *Save* writes a `.d2c.json`
  file, *Open* reads one back, *PNG*/*SVG* export the current plate with icons
  embedded.

Keys: `V` select, `H` pan (or hold Space), `Ctrl+wheel` zoom, `Shift+1` fit,
`Ctrl+Z`/`Ctrl+Shift+Z` undo/redo, `Ctrl+D` duplicate, `Ctrl+C`/`Ctrl+V`,
`Delete`, `Enter`/`F2` edit label, `Esc` back to select.

## Layout

```
src/features/canvas/
  model/        serializable PictureBook / Page / CellRecord types, pure book ops, storage
  providers/    one folder per cloud: aws/, azure/, gcp/ (group containers, colors, accents)
  icons/        catalog over the downloaded manifests (lookup, ranked search)
  graph/        maxGraph setup, styles, freehand shape and geometry, (de)serialization, export
  controller/   CanvasController: the only API the React UI uses to drive the canvas
  components/   React UI: palette, toolbar, inspector, page strip, present mode
public/icons/<provider>/   downloaded icons + manifest.json (git-ignored, see scripts/icons)
```

See `docs/adr/0002-maxgraph-canvas.md` for why the canvas uses maxGraph and
where ReactFlow fits.

## Example

`examples/web-app-evolution.d2c.json` is a three-plate series (one server, then
tiers, then serverless). Open it with *Open* in the header, then *Present*.
