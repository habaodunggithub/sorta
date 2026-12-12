import { icons, type IconName } from '../design/icons';

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="svgicon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      // Static markup copied from the design file.
      dangerouslySetInnerHTML={{ __html: icons[name] }}
    />
  );
}
