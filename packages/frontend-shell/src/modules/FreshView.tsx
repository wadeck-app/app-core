import React, { useRef, useState } from 'react';
import { ButtonAction } from '@wadeck-app/dsl-ui';

// Controls that are built on something else than a text field (no `input` event): pressing one counts as typing.
const PRESSED_CONTROLS = '[role="switch"],[role="checkbox"],[role="radio"],[role="combobox"],[role="option"],[role="slider"],input[type="checkbox"],input[type="radio"]';

interface Shown {
  build: string | undefined;
  rawYaml: string;
}

// Keeps a module view in step with the build of its module. A view nobody typed in takes a new build at once (the key the caller puts on `build`
// runs it again, sources included); one the user typed in stays as it is, with a notice and the button that reloads it.
export function FreshView({
  moduleId,
  build,
  rawYaml,
  compact = false,
  children,
}: {
  moduleId: string;
  build: string | undefined;
  rawYaml: string;
  // For the top bar and overlay widgets: the button only, the notice in its tooltip.
  compact?: boolean;
  children: (rawYaml: string, build: string | undefined) => React.ReactNode;
}): React.ReactElement {
  const touched = useRef(false);
  const [shown, setShown] = useState<Shown>({ build, rawYaml });
  const stale = build !== undefined && shown.build !== undefined && build !== shown.build;
  const held = stale && touched.current;
  if (!held && (shown.build !== build || shown.rawYaml !== rawYaml)) {
    touched.current = false;
    setShown({ build, rawYaml });
  }
  const view = held ? shown : { build, rawYaml };

  const typed = (): void => {
    touched.current = true;
  };
  const pressed = (event: React.SyntheticEvent): void => {
    if (event.target instanceof Element && event.target.closest(PRESSED_CONTROLS) !== null) {
      typed();
    }
  };
  const reload = (): void => {
    touched.current = false;
    setShown({ build, rawYaml });
  };
  const notice = `Module "${moduleId}" was updated. This view is still the one you typed in, and what you send now goes to the new version. Reloading the view clears what you typed.`;
  const button = (
    <ButtonAction label="Reload view" variant="secondary" size="xs" tooltip={compact ? notice : undefined} onClick={reload} />
  );

  return (
    <>
      {held &&
        (compact ? (
          <span role="status">{button}</span>
        ) : (
          <div role="status" className="mb-2 flex flex-wrap items-center gap-2 rounded border border-warning bg-surface px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">{notice}</span>
            {button}
          </div>
        ))}
      <div className="contents" onInputCapture={typed} onChangeCapture={typed} onClickCapture={pressed} onPointerDownCapture={pressed}>
        {children(view.rawYaml, view.build)}
      </div>
    </>
  );
}
