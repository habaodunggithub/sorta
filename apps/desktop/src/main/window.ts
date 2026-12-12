const DESIGN = { width: 1440, height: 900 };
/** The smallest window the design is drawn for. */
const SMALLEST = { width: 960, height: 720 };

/**
 * Sizes for a screen. Some have less room than the design needs, such as 1080p at
 * 150 % on Windows: there the interface is zoomed out instead of being cut off.
 */
export function fitWindow(area: { width: number; height: number }) {
  const zoom = Math.min(1, area.width / SMALLEST.width, area.height / SMALLEST.height);
  return {
    width: Math.min(DESIGN.width, area.width),
    height: Math.min(DESIGN.height, area.height),
    minWidth: Math.floor(SMALLEST.width * zoom),
    minHeight: Math.floor(SMALLEST.height * zoom),
    zoom,
  };
}

/**
 * Windows: no title bar, only the window's three buttons over the top right
 * corner of the page, in the ink of the theme.
 */
export function titleBar(dark: boolean) {
  return { color: '#00000000', symbolColor: dark ? '#eaf7ef' : '#142d29', height: 40 };
}
