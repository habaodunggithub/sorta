import { useState, type CSSProperties, type HTMLAttributes } from 'react';

const MAX = 3;

/** Zoom and pan of the preview dialogs; linked when several previews share it. */
export function useZoom() {
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number }>();

  const change = (step: number) =>
    setView((current) => {
      const zoom = Math.max(1, Math.min(MAX, current.zoom + step));
      return zoom === 1 ? { zoom, x: 0, y: 0 } : { ...current, zoom };
    });

  const release = () => setDrag(undefined);
  const frame: HTMLAttributes<HTMLDivElement> = {
    style: {
      '--zoom': view.zoom,
      '--pan-x': `${view.x}px`,
      '--pan-y': `${view.y}px`,
      cursor: view.zoom > 1 ? (drag ? 'grabbing' : 'grab') : undefined,
    } as CSSProperties,
    onPointerDown: (e) => {
      if (view.zoom <= 1 || (e.target as Element).closest('button, video')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ x: e.clientX - view.x, y: e.clientY - view.y });
    },
    onPointerMove: (e) => {
      if (drag) setView({ ...view, x: e.clientX - drag.x, y: e.clientY - drag.y });
    },
    onPointerUp: release,
    onPointerCancel: release,
  };

  return {
    zoom: view.zoom,
    change,
    reset: () => setView({ zoom: 1, x: 0, y: 0 }),
    frame,
  };
}
