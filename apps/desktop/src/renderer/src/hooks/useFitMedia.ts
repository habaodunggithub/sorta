import { useEffect, type RefObject } from 'react';

/*
 * The prototype's layout pass: frames are sized to the picture or video inside
 * them, so nothing is cropped or letterboxed. Added for the video controls: the
 * height they take, and a card wide enough to hold them.
 */

/** Narrowest card that still fits the video controls. */
const CONTROLS_WIDTH = 340;

function dimensions(media: Element): number {
  const [width, height] =
    media instanceof HTMLVideoElement
      ? [media.videoWidth, media.videoHeight]
      : [(media as HTMLImageElement).naturalWidth, (media as HTMLImageElement).naturalHeight];
  return width && height ? width / height : 0;
}

function put(element: HTMLElement, name: string, value: string): void {
  if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
}

/** Adding a class that is already there would still count as a change to observe. */
function mark(element: HTMLElement, name: string): void {
  if (!element.classList.contains(name)) element.classList.add(name);
}

function layout(app: HTMLElement): void {
  const viewport = window.innerHeight;
  app.querySelectorAll<HTMLElement>('.preview').forEach((preview) => {
    const media = preview.querySelector('img, video');
    const ratio = media ? dimensions(media) : 0;
    if (!ratio) return;
    mark(preview, 'media-fit');
    put(preview, '--media-ratio', String(ratio));

    const deck = preview.closest<HTMLElement>('.deck');
    const compare = preview.closest<HTMLElement>('.compare-grid');
    const workspace = preview.closest<HTMLElement>('.preview-workspace');
    if (deck) {
      const main = deck.closest('.main');
      const card = preview.closest('.filecard');
      if (!main || !card) return;
      const style = getComputedStyle(card);
      const padding = [
        style.paddingLeft,
        style.paddingRight,
        style.borderLeftWidth,
        style.borderRightWidth,
      ].reduce((sum, value) => sum + parseFloat(value), 0);
      // The video controls take height that the picture must leave free.
      const bar = card.querySelector<HTMLElement>('.videobar');
      const controls = bar?.offsetHeight ?? 0;
      const cap = Math.max(150, viewport - deck.getBoundingClientRect().top - 235 - controls);
      const mediaWidth = Math.floor(cap * ratio);
      // A tall video keeps its shape inside a card that is wider than the picture.
      if (bar) put(preview, '--fit-media', `${mediaWidth}px`);
      const narrowest = bar ? CONTROLS_WIDTH : 0;
      const width = `${Math.min(main.clientWidth, Math.max(narrowest, Math.floor(mediaWidth + padding)))}px`;
      mark(deck, 'media-deck');
      put(deck, '--fit-deck', width);
      const actions = deck.nextElementSibling as HTMLElement | null;
      if (actions) put(actions, '--fit-deck', width);
    } else if (compare) {
      const card = preview.parentElement!;
      const column = (compare.clientWidth - 14) / 2;
      const height = Math.max(125, compare.clientHeight - 110);
      mark(card, 'media-compare');
      put(card, '--fit-card', `${Math.floor(Math.min(column, height * ratio + 22))}px`);
    } else if (workspace) {
      const tools = workspace.querySelector<HTMLElement>('.preview-tools');
      const controls = workspace.querySelector<HTMLElement>('.videobar')?.offsetHeight ?? 0;
      const used = (tools?.offsetHeight ?? 0) + controls;
      const height = Math.max(140, workspace.clientHeight - used - 24);
      put(
        preview,
        '--fit-width',
        `${Math.floor(Math.min(workspace.clientWidth, height * ratio))}px`,
      );
    }
  });

  const group = app.querySelector<HTMLElement>('.group');
  if (!group) return;
  const cards = [...group.querySelectorAll<HTMLElement>('.similarcard')];
  const style = getComputedStyle(group);
  const columns = style.gridTemplateColumns.split(' ').filter(Boolean).length || 2;
  const gap = parseFloat(style.columnGap) || 14;
  const rows = Math.ceil(cards.length / columns);
  const widest = (group.clientWidth - (columns - 1) * gap) / columns;
  const short = viewport <= 800;
  const free = viewport - group.getBoundingClientRect().top - (short ? 175 : 185);
  const cap = Math.max(
    100,
    Math.min(370, (free - (rows - 1) * gap) / Math.max(1, rows) - (short ? 36 : 44)),
  );
  cards.forEach((card) => {
    const media = card.querySelector('img, video');
    const ratio = media ? dimensions(media) : 0;
    if (!ratio) return;
    mark(card, 'media-sim');
    put(card, '--media-ratio', String(ratio));
    put(card, '--fit-card', `${Math.floor(Math.min(widest, cap * ratio + 22))}px`);
  });
}

export function useFitMedia(app: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const root = app.current!;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => layout(root));
    };
    // React rewrites `class` when a card is selected, so classes are watched too.
    const observer = new MutationObserver(schedule);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    root.addEventListener('load', schedule, true);
    root.addEventListener('loadedmetadata', schedule, true);
    window.addEventListener('resize', schedule);
    // Text set in a font that arrives late moves the cards; measure again then.
    document.fonts.addEventListener('loadingdone', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      root.removeEventListener('load', schedule, true);
      root.removeEventListener('loadedmetadata', schedule, true);
      window.removeEventListener('resize', schedule);
      document.fonts.removeEventListener('loadingdone', schedule);
    };
  }, [app]);
}
