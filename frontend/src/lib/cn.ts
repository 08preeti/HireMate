/** Tailwind class combiner. Falsy values are dropped; later classes win in the DOM. */
export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}
