# apps/studio/src/features/canvas

The cloud infrastructure canvas (step 1). Rules that keep it maintainable:

- **Only `graph/` and `controller/` import maxGraph.** Components call
  `CanvasController` and listen to its events (`change`, `selection`, `tool`,
  `zoom`, `history`).
- **`model/` is the contract.** A page is a list of `CellRecord`s (icon, group,
  text, stroke, edge) with plain style objects. Nothing in it depends on
  maxGraph, so the agent services can read saved books without a browser.
- **Cell values are `CellData`** (kind, label, meta). It is immutable; label edits
  replace it so undo works, and `clone()` keeps copy/paste independent.
- **Key-value properties live in `CellData.meta.properties`** and in
  `CellRecord.properties` (`model/properties.ts` validates them: unique keys,
  64-character keys, 2000-character values, 100 pairs). `setCellProperties`
  replaces the value, so it is one undoable edit. Tooltips are built as DOM
  nodes with `textContent`, never HTML strings, because property text is user
  input.
- **Generic shapes and the user's own icons are provider-neutral** (`shape` and
  `image` kinds). The boundary rule never sees them. Shapes are listed in
  `shapes/index.ts`; block arrows are our own `d2cBlockArrow` shape. User icons
  live once in `PictureBook.assets` as data URLs (`model/assets.ts`,
  `icons/importIcon.ts` sanitizes and downscales); image cells keep only the
  asset id, and the controller resolves it (`setAssets`).
- **Freehand strokes are vertices** with the `d2cFreehand` shape and normalized
  points, so they move, scale and undo like everything else. Hit testing follows
  the stroke path, not its bounding box.
- **Providers live in their own folders** (`providers/aws|azure|gcp`). Adding a
  provider means a new folder, an entry in `providers/index.ts`, and a source
  module in `scripts/icons/providers/`.
- **Previews are rendered, never stored.** Thumbnails and slides are rebuilt from
  cells, so imported files cannot carry markup into the page.
- **Diagram rules run after every edit** (`model/rules.ts`). The controller rolls
  back any model edit that creates a new rule conflict, keeps it out of undo
  history, and emits a `notice`. Today's rule: no cell of one provider inside or
  overlapping another provider's container.
