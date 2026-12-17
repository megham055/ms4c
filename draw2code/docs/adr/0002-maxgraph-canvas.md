# 0002: maxGraph for the infrastructure canvas, ReactFlow for workflows

Status: accepted (step 1)

## Context

Step 1 needs a canvas for cloud architecture diagrams: hundreds of provider
icons, nested containers (account, region, VPC, subnet, resource group),
orthogonal links with labels, freehand ink, undo, and SVG/PNG export. The
platform also needs an operational workflow builder later, and both maxGraph
and ReactFlow were named.

## Decision

- The infrastructure canvas uses **maxGraph** (`@maxgraph/core`, Apache-2.0).
  It brings nested containers with drop targets, orthogonal and elbow edge
  routing, connection handling, rubber-band selection, undo, clipboard and an
  SVG renderer we can snapshot for thumbnails and export.
- **ReactFlow** (`@xyflow/react`, already a Studio dependency) stays reserved for
  the workflow editor in `features/workflows`, where nodes are React forms built
  from JSON Schema. It is not used inside the canvas: mixing two scene graphs on
  one surface would split selection, undo and export.
- The saved format is our own `PictureBook` JSON (see `features/canvas/model`),
  not maxGraph XML, so services read diagrams without a browser library.

## Consequences

- maxGraph is about 440 KB minified (115 KB gzipped); it ships in its own chunk.
- maxGraph details stay behind `CanvasController`, so swapping the renderer later
  touches `graph/` and `controller/` only.
