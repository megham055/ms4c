import { useEffect, useRef } from 'react';
import { CanvasController } from '../controller/CanvasController';
import type { IconCatalog } from '../icons/catalog';

interface GraphCanvasProps {
  catalog: IconCatalog;
  onReady(controller: CanvasController | null, host: HTMLElement | null): void;
}

/** Hosts the maxGraph container. Palette drops arrive through paletteDrag.ts. */
export function GraphCanvas({ catalog, onReady }: GraphCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<CanvasController | null>(null);

  useEffect(() => {
    const ctrl = new CanvasController(hostRef.current!, catalog);
    ctrlRef.current = ctrl;
    onReady(ctrl, hostRef.current);
    return () => {
      onReady(null, null);
      ctrl.destroy();
      ctrlRef.current = null;
    };
    // The controller lives for the component's lifetime; catalog updates go through setCatalog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => ctrlRef.current?.setCatalog(catalog), [catalog]);

  return <div ref={hostRef} className="graph-host" tabIndex={-1} data-testid="canvas" />;
}
