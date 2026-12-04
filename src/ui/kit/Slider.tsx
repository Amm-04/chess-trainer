import type { ComponentProps } from 'react';
import { Slider as SliderPrimitive } from 'radix-ui';
import { cn } from './cn';

/**
 * `aria-label` / `aria-valuetext` name the thumb, which is the element with role="slider"
 * (Radix would otherwise put them on the non-interactive root).
 */
export function Slider({
  className, value, defaultValue, min = 0, 'aria-label': ariaLabel, 'aria-valuetext': ariaValueText, ...props
}: ComponentProps<typeof SliderPrimitive.Root>) {
  const thumbs = (value ?? defaultValue ?? [min]).length;
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={value}
      defaultValue={defaultValue}
      min={min}
      className={cn(
        'relative flex w-full touch-none items-center select-none data-[disabled]:opacity-45',
        'data-[orientation=horizontal]:h-5',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track data-slot="slider-track" className="relative h-1.5 grow overflow-hidden rounded-full bg-overlay">
        <SliderPrimitive.Range data-slot="slider-range" className="absolute h-full bg-accent" />
      </SliderPrimitive.Track>
      {Array.from({ length: thumbs }, (_, i) => (
        <SliderPrimitive.Thumb
          key={i}
          aria-label={ariaLabel}
          aria-valuetext={ariaValueText}
          data-slot="slider-thumb"
          className={cn(
            'block size-4 cursor-grab rounded-full border-2 border-accent bg-fg transition-transform',
            'hover:scale-110 active:cursor-grabbing motion-reduce:transition-none',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        />
      ))}
    </SliderPrimitive.Root>
  );
}
