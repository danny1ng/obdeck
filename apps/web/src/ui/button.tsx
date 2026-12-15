import type { ComponentProps } from 'react';

const STYLES = {
  plain: 'bg-control hover:bg-[#384752]',
  quiet: 'hover:bg-control aria-pressed:bg-control',
  primary: 'bg-ink font-semibold text-panel hover:bg-white',
} as const;

export const buttonClass = (look: keyof typeof STYLES = 'plain') =>
  `inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md px-4 py-1.5 outline-offset-2 outline-trace focus-visible:outline-2 disabled:cursor-default disabled:opacity-40 ${STYLES[look]}`;

export function Button({
  look,
  className = '',
  ...props
}: ComponentProps<'button'> & { look?: keyof typeof STYLES }) {
  return (
    <button type="button" className={`${buttonClass(look)} ${className}`} {...props} />
  );
}
