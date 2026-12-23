import React from 'react';
import { Link, useLocation } from 'react-router-dom';

// One "not found" for every route the shell cannot serve: it names the address and offers the way back, never a dead end.
export function NotFound({ reason }: { reason: string }): React.ReactElement {
  const { pathname } = useLocation();
  return (
    <div className="space-y-2 p-4 text-muted">
      <p>{`Page not found (${reason}): ${pathname}`}</p>
      <p>
        <Link to="/" className="text-accent underline">
          Back to the dashboard
        </Link>
      </p>
    </div>
  );
}
