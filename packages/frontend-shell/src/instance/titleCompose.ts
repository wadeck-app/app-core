export const TITLE_VARIANTS = ['bracket', 'paren', 'dot', 'emoji', 'suffix'] as const;
export type TitleVariant = (typeof TITLE_VARIANTS)[number];

// How the prefix of the instance and the page's own title become the document title. No prefix: the title as it is.
export function composeTitle(variant: TitleVariant, prefix: string | undefined, title: string): string {
  if (prefix === undefined) {
    return title;
  }
  switch (variant) {
    case 'bracket':
      return `[${prefix}] ${title}`;
    case 'paren':
      return `(${prefix}) ${title}`;
    case 'dot':
      return `${prefix} · ${title}`;
    case 'emoji':
      return `🛠️ ${prefix} ${title}`;
    case 'suffix':
      return `${title} [${prefix}]`;
  }
}
