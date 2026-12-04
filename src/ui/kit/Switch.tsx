import type { ComponentProps } from 'react';
import { Switch as SwitchPrimitive } from 'radix-ui';
import { cn } from './cn';

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-line-strong bg-overlay p-0.5',
        'transition-colors duration-100 data-[state=checked]:border-accent data-[state=checked]:bg-accent',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:opacity-45',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'block size-3.5 rounded-full bg-fg transition-transform duration-100 motion-reduce:transition-none',
          'data-[state=checked]:translate-x-4 data-[state=checked]:bg-accent-fg',
        )}
      />
    </SwitchPrimitive.Root>
  );
}
