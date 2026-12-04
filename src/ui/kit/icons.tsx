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
export const FlipIcon = (p: ComponentProps<'svg'>) => (
  <Icon {...p}><path d="M7 4v16M7 4L4 7M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3" /></Icon>
);
export const UndoIcon = (p: ComponentProps<'svg'>) => (
  <Icon {...p}><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 010 11H11" /></Icon>
);
export const FlagIcon = (p: ComponentProps<'svg'>) => (
  <Icon {...p}><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></Icon>
);
export const CopyIcon = (p: ComponentProps<'svg'>) => (
  <Icon {...p}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M15 9V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7a2 2 0 002 2h3" /></Icon>
);
export const VolumeIcon = (p: ComponentProps<'svg'>) => (
  <Icon {...p}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11" /></Icon>
);
export const VolumeOffIcon = (p: ComponentProps<'svg'>) => (
  <Icon {...p}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></Icon>
);
