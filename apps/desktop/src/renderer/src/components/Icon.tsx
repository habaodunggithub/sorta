import { icons, type IconName } from '../design/icons';
import own from './ownIcons.json';

/** The design's icons, and the few added at the owner's request. */
const all = { ...icons, ...own };

export function Icon({ name }: { name: IconName | keyof typeof own }) {
  return (
    <svg
      className="svgicon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      // Static markup from our own files.
      dangerouslySetInnerHTML={{ __html: all[name] }}
    />
  );
}
