/**
 * Style builders. Every visual decision for cells lives here so the canvas
 * keeps one consistent look and styles stay easy to change.
 */
import type { CellStyle } from '@maxgraph/core';
import type { GroupTemplate } from '../providers';
import type { ShapeDef } from '../shapes';
import { FREEHAND_SHAPE } from './FreehandShape';

export const FONT = 'Inter, "Segoe UI", system-ui, sans-serif';
export const ICON_SIZE = 56;

export type EdgeRouting = 'orthogonal' | 'straight' | 'curved' | 'elbow';
export type LinePattern = 'solid' | 'dashed' | 'dotted';

export function iconStyle(image: string): CellStyle {
  return {
    shape: 'image',
    image,
    imageAspect: true,
    perimeter: 'rectanglePerimeter',
    verticalLabelPosition: 'bottom',
    verticalAlign: 'top',
    labelPosition: 'center',
    align: 'center',
    fontFamily: FONT,
    fontSize: 11,
    fontColor: '#1F2933',
    spacingTop: 2,
    labelBackgroundColor: 'none',
    whiteSpace: 'wrap',
  };
}

/** A generic shape: white fill, slate outline, label centered inside. */
export function shapeStyle(def: ShapeDef): CellStyle {
  return {
    ...(def.style as CellStyle),
    fillColor: '#FFFFFF',
    strokeColor: '#4A5568',
    strokeWidth: 1.5,
    perimeter: def.style.shape === 'ellipse' ? 'ellipsePerimeter'
      : def.style.shape === 'rhombus' ? 'rhombusPerimeter'
        : def.style.shape === 'triangle' ? 'trianglePerimeter'
          : def.style.shape === 'hexagon' ? 'hexagonPerimeter' : 'rectanglePerimeter',
    fontFamily: FONT,
    fontSize: 12,
    fontColor: '#1F2933',
    align: 'center',
    verticalAlign: 'middle',
    whiteSpace: 'wrap',
    labelBackgroundColor: 'none',
  };
}

export function groupStyle(t: GroupTemplate, image?: string): CellStyle {
  return {
    shape: image ? 'label' : 'rectangle',
    ...(image ? { image, imageWidth: 24, imageHeight: 24, imageAlign: 'left', imageVerticalAlign: 'top' } : {}),
    rounded: false,
    strokeColor: t.strokeColor,
    strokeWidth: 1.5,
    fillColor: t.fillColor,
    dashed: Boolean(t.dashed),
    fontColor: t.fontColor,
    fontFamily: FONT,
    fontSize: 12,
    fontStyle: 1,
    align: 'left',
    verticalAlign: 'top',
    spacingLeft: image ? 30 : 8,
    spacingTop: 5,
  };
}

export function textStyle(): CellStyle {
  return {
    shape: 'text',
    fillColor: 'none',
    strokeColor: 'none',
    fontFamily: FONT,
    fontSize: 14,
    fontColor: '#1F2933',
    align: 'left',
    verticalAlign: 'top',
    whiteSpace: 'wrap',
    autoSize: true,
  };
}

export interface PenOptions {
  color: string;
  width: number;
  /** 0..100; highlighters draw at 35. */
  opacity: number;
}

export function strokeStyle(pen: PenOptions): CellStyle {
  return {
    shape: FREEHAND_SHAPE,
    strokeColor: pen.color,
    strokeWidth: pen.width,
    opacity: pen.opacity,
    fillColor: 'none',
    pointerEvents: false,
    perimeter: 'rectanglePerimeter',
    editable: false,
  };
}

/**
 * Straight and curved lines switch routing off with noEdgeStyle: leaving
 * edgeStyle out is not enough, because the default edge style routes
 * orthogonally. Undefined values are removed when patched onto a cell.
 */
export function routingStyle(routing: EdgeRouting): CellStyle {
  switch (routing) {
    case 'straight':
      return { edgeStyle: undefined, noEdgeStyle: true, curved: false, rounded: false };
    case 'curved':
      return { edgeStyle: undefined, noEdgeStyle: true, curved: true, rounded: false };
    case 'elbow':
      return { edgeStyle: 'elbowEdgeStyle', noEdgeStyle: undefined, curved: false, rounded: true };
    default:
      return { edgeStyle: 'orthogonalEdgeStyle', noEdgeStyle: undefined, curved: false, rounded: true };
  }
}

export function routingOf(style: CellStyle): EdgeRouting {
  if (style.noEdgeStyle) return style.curved ? 'curved' : 'straight';
  if (style.edgeStyle === 'orthogonalEdgeStyle') return 'orthogonal';
  if (style.edgeStyle === 'elbowEdgeStyle') return 'elbow';
  return style.curved ? 'curved' : 'straight';
}

export function patternStyle(pattern: LinePattern): CellStyle {
  if (pattern === 'solid') return { dashed: false, dashPattern: undefined };
  return { dashed: true, dashPattern: pattern === 'dotted' ? '1 4' : '6 4' };
}

export function patternOf(style: CellStyle): LinePattern {
  if (!style.dashed) return 'solid';
  return style.dashPattern === '1 4' ? 'dotted' : 'dashed';
}

export function edgeStyle(): CellStyle {
  return {
    ...routingStyle('orthogonal'),
    strokeColor: '#4A5568',
    strokeWidth: 1.5,
    endArrow: 'block',
    endSize: 7,
    startArrow: 'none',
    fontFamily: FONT,
    fontSize: 11,
    fontColor: '#1F2933',
    labelBackgroundColor: '#FFFFFF',
    jettySize: 'auto',
    orthogonalLoop: true,
  };
}
