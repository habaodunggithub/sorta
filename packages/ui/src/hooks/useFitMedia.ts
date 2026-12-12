import { useEffect, type RefObject } from 'react';

/*
 * The prototype's layout pass: frames are sized to the picture or video inside
 * them, so nothing is cropped or letterboxed. Added here: the card waiting under
 * the top one is sized the same way, and room is made for the video controls.
 */

/** Narrowest card that still fits the video controls. */
const CONTROLS_WIDTH = 340;
/** Narrowest card on a phone: a name and its details still read in two lines. */
const NAME_WIDTH = 240;
/** How much smaller than the top card the next one waits. */
const WAITING_SCALE = 0.9;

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

/** Height left for the deck between the progress bar and the buttons. */
function deckSlot(deck: HTMLElement, main: HTMLElement): number {
  const actions = deck.nextElementSibling as HTMLElement | null;
  const hint = actions?.nextElementSibling as HTMLElement | null;
  const style = getComputedStyle(deck);
  const below = (actions?.offsetHeight ?? 0) + (hint?.offsetHeight ?? 0);
  return (
    main.getBoundingClientRect().bottom -
    deck.getBoundingClientRect().top -
    parseFloat(style.marginBottom) -
    parseFloat(style.paddingBottom) -
    below
  );
}

interface Space {
  top: number;
  width: number;
  /** Tallest a card may be. */
  height: number;
}

/** Width the card needs for its picture or video, or null if it has neither. */
function cardWidth(card: HTMLElement, space: Space): number | null {
  const preview = card.querySelector<HTMLElement>(':scope > .preview');
  const media = preview?.querySelector('img, video');
  const ratio = media ? dimensions(media) : 0;
  if (!preview || !ratio) return null;
  mark(preview, 'media-fit');
  put(preview, '--media-ratio', String(ratio));

  const style = getComputedStyle(card);
  const padding = [
    style.paddingLeft,
    style.paddingRight,
    style.borderLeftWidth,
    style.borderRightWidth,
  ].reduce((sum, value) => sum + parseFloat(value), 0);
  // The video controls take height that the picture must leave free.
  const bar = card.querySelector<HTMLElement>(':scope > .videobar');
  // The prototype's limit, tightened when a long name or the controls need more room.
  // The room the prototype leaves below the card for the buttons and the bar.
  const mobile = isMobile(card);
  const reserve = mobile ? 245 : 235;
  const cap = Math.max(
    // A short phone has less to give than any desktop window.
    mobile ? 90 : 150,
    Math.min(
      window.innerHeight - space.top - reserve - (bar?.offsetHeight ?? 0),
      space.height - (card.offsetHeight - preview.offsetHeight),
    ),
  );
  const mediaWidth = Math.floor(cap * ratio);
  // A tall video keeps its shape inside a card that is wider than the picture.
  if (bar) put(preview, '--fit-media', `${mediaWidth}px`);
  // So does a tall photo on a phone, where the name needs more room than it.
  else if (mobile) put(preview, '--fit-width', `${mediaWidth}px`);
  const narrowest = bar ? CONTROLS_WIDTH : mobile ? NAME_WIDTH : 0;
  return Math.min(space.width, Math.max(narrowest, Math.floor(cap * ratio + padding)));
}

/**
 * A preview without a picture has a fixed height in the design. On a short phone
 * it gives up height, so that the buttons keep their place.
 */
function limitPreview(card: HTMLElement, room: number): void {
  const preview = card.querySelector<HTMLElement>(':scope > .preview:not(.media-fit)');
  if (!preview) return;
  const rest = card.offsetHeight - preview.offsetHeight;
  put(preview, '--room', `${Math.floor(Math.max(90, room - rest))}px`);
}

/**
 * Sizes the top card, and the one waiting under it, each to its own file. A card's
 * text wraps by its width, so a second pass measures at the width just set.
 */
export function fitDeck(deck: HTMLElement): void {
  sizeDeck(deck);
  sizeDeck(deck);
}

const isMobile = (element: Element) => !!element.closest('.app.mobile');

function sizeDeck(deck: HTMLElement): void {
  const main = deck.closest<HTMLElement>('.main');
  if (!main) return;
  const top = deck.querySelector<HTMLElement>(':scope > .filecard:not(.under)');
  const under = deck.querySelector<HTMLElement>(':scope > .filecard.under');
  const space = {
    top: deck.getBoundingClientRect().top,
    width: main.clientWidth,
    height: deckSlot(deck, main),
  };

  if (top) {
    const width = cardWidth(top, space);
    if (width === null) {
      if (deck.classList.contains('media-deck')) deck.classList.remove('media-deck');
    } else {
      mark(deck, 'media-deck');
      put(deck, '--fit-deck', `${width}px`);
    }
  }
  if (under) put(under, '--own', `${cardWidth(under, space) ?? main.clientWidth}px`);
  if (isMobile(deck)) {
    if (top) limitPreview(top, space.height);
    if (under) limitPreview(under, space.height);
  }
  if (!under || !top) return;
  // Small enough to hide behind the top card, whatever its own shape.
  const scale =
    WAITING_SCALE *
    Math.min(1, top.offsetWidth / under.offsetWidth, top.offsetHeight / under.offsetHeight);
  put(under, '--under-scale', scale.toFixed(3));
}

function layout(app: HTMLElement): void {
  const viewport = window.innerHeight;
  app.querySelectorAll<HTMLElement>('.deck').forEach(fitDeck);
  app.querySelectorAll<HTMLElement>('.preview').forEach((preview) => {
    if (preview.closest('.deck')) return;
    const media = preview.querySelector('img, video');
    const ratio = media ? dimensions(media) : 0;
    if (!ratio) return;
    mark(preview, 'media-fit');
    put(preview, '--media-ratio', String(ratio));

    const compare = preview.closest<HTMLElement>('.compare-grid');
    const workspace = preview.closest<HTMLElement>('.preview-workspace');
    const mobile = isMobile(preview);
    if (compare) {
      const card = preview.parentElement!;
      // A phone shows the two files one above the other.
      const column = mobile ? compare.clientWidth - 8 : (compare.clientWidth - 14) / 2;
      const height = Math.max(
        125,
        mobile ? Math.min(270, viewport * 0.35) : compare.clientHeight - 110,
      );
      mark(card, 'media-compare');
      put(card, '--fit-card', `${Math.floor(Math.min(column, height * ratio + 22))}px`);
    } else if (workspace) {
      const tools = workspace.querySelector<HTMLElement>('.preview-tools');
      const controls = workspace.querySelector<HTMLElement>('.videobar')?.offsetHeight ?? 0;
      const used = (tools?.offsetHeight ?? 0) + controls;
      const height = mobile
        ? Math.min(viewport * 0.48, 420) - controls
        : Math.max(140, workspace.clientHeight - used - 24);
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
  const mobile = isMobile(group);
  const short = viewport <= 800 && !mobile;
  const reserve = mobile ? 180 : short ? 175 : 185;
  const free = viewport - group.getBoundingClientRect().top - reserve;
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
