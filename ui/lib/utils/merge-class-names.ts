import { type ClassNameValue, twMerge } from "tailwind-merge";

/** Joins class names, letting later Tailwind classes override earlier ones. shadcn/ui components rely on it. */
export function mergeClassNames(...classNames: ClassNameValue[]): string {
  return twMerge(classNames);
}
