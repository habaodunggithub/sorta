import type { ButtonHTMLAttributes } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement>;

const withClass = (base: string, { className, ...props }: Props) => (
  <button type="button" className={className ? `${base} ${className}` : base} {...props} />
);

export const Primary = (props: Props) => withClass('primary', props);
export const Secondary = (props: Props) => withClass('secondary', props);
export const LinkButton = (props: Props) => withClass('linkbtn', props);
