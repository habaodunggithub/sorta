import { Secondary } from '../components/Buttons';
import type { useZoom } from '../hooks/useZoom';

export function ZoomTools({ zoom }: { zoom: ReturnType<typeof useZoom> }) {
  return (
    <>
      <Secondary aria-label="Zoom out" onClick={() => zoom.change(-0.25)}>
        −
      </Secondary>
      <span className="zoom-label">{Math.round(zoom.zoom * 100)}%</span>
      <Secondary aria-label="Zoom in" onClick={() => zoom.change(0.25)}>
        +
      </Secondary>
      <Secondary onClick={zoom.reset}>Fit</Secondary>
    </>
  );
}
