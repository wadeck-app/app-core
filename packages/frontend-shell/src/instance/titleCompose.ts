// The document title: what the user typed as prefix (the whole of it, no brackets added), a space, the page's own title.
export function composeTitle(prefix: string | undefined, title: string): string {
  return prefix === undefined || prefix === '' ? title : `${prefix} ${title}`;
}
