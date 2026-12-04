import type { ComponentProps } from 'react';

/** Small stroke icons used inside kit components. Decorative: always aria-hidden. */
function Icon({ children, ...props }: ComponentProps<'svg'>) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

export const CloseIcon = (p: ComponentProps<'svg'>) => <Icon {...p}><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const ChevronDownIcon = (p: ComponentProps<'svg'>) => <Icon {...p}><path d="M6 9l6 6 6-6" /></Icon>;
export const ChevronUpIcon = (p: ComponentProps<'svg'>) => <Icon {...p}><path d="M6 15l6-6 6 6" /></Icon>;
export const CheckIcon = (p: ComponentProps<'svg'>) => <Icon {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
