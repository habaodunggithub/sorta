import { useRef, useState, type CSSProperties, type HTMLAttributes } from 'react';

const MAX = 3;

interface Point {
  x: number;
  y: number;
}

const distance = ([a, b]: Point[]) => Math.hypot(a!.x - b!.x, a!.y - b!.y);

/**
 * Zoom and pan of the preview dialogs; linked when several previews share it.
 * Two fingers zoom, one finger or the mouse drags.
 */
export function useZoom() {
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [drag, setDrag] = useState<Point>();
  const fingers = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; zoom: number }>(null);

  const scaled = (current: typeof view, wanted: number) => {
    const zoom = Math.max(1, Math.min(MAX, wanted));
    return zoom === 1 ? { zoom, x: 0, y: 0 } : { ...current, zoom };
  };
  const change = (step: number) => setView((current) => scaled(current, current.zoom + step));

  const release = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    pinch.current = null;
    setDrag(undefined);
  };
  const frame: HTMLAttributes<HTMLDivElement> = {
    style: {
      '--zoom': view.zoom,
      '--pan-x': `${view.x}px`,
      '--pan-y': `${view.y}px`,
      cursor: view.zoom > 1 ? (drag ? 'grabbing' : 'grab') : undefined,
      // At 100% a vertical swipe scrolls the dialog; enlarged, it moves the picture.
      touchAction: view.zoom > 1 ? 'none' : 'pan-y',
    } as CSSProperties,
    onPointerDown: (e) => {
      if ((e.target as Element).closest('button, video')) return;
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size === 2) {
        pinch.current = { distance: distance([...fingers.current.values()]), zoom: view.zoom };
        setDrag(undefined);
        return;
      }
      if (view.zoom <= 1) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ x: e.clientX - view.x, y: e.clientY - view.y });
    },
    onPointerMove: (e) => {
      if (!fingers.current.has(e.pointerId)) return;
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const start = pinch.current;
      if (start && fingers.current.size === 2) {
        const ratio = distance([...fingers.current.values()]) / (start.distance || 1);
        setView((current) => scaled(current, start.zoom * ratio));
      } else if (drag) {
        setView({ ...view, x: e.clientX - drag.x, y: e.clientY - drag.y });
      }
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: release,
  };

  return {
    zoom: view.zoom,
    change,
    reset: () => setView({ zoom: 1, x: 0, y: 0 }),
    frame,
  };
}
