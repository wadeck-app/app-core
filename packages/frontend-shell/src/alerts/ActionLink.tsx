import React from 'react';
import { Link, useInRouterContext } from 'react-router-dom';

// dsl-ui's ButtonAction has no href, so a link action is a real anchor. A path of the app goes through the router (no reload; a modified or
// middle click keeps the browser's behaviour, react-router's Link does that); an http(s) address is a plain anchor. The shell is always in a
// router; without one (a test) the path is a plain anchor too.
const LINK_CLASS = 'inline-flex items-center rounded px-2 py-1 text-xs font-medium text-primary underline-offset-2 hover:underline';
export function ActionLink({ label, href }: { label: string; href: string }): React.ReactElement {
  const inRouter = useInRouterContext();
  return href.startsWith('/') && inRouter ? (
    <Link to={href} className={LINK_CLASS}>
      {label}
    </Link>
  ) : (
    <a href={href} className={LINK_CLASS}>
      {label}
    </a>
  );
}
