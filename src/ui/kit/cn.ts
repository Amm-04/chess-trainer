import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Joins class names and resolves conflicting Tailwind utilities (last one wins). */
export function cn(...classes: ClassValue[]): string {
  return twMerge(clsx(classes));
}
