import React from 'react';
import { CalendarClock, Undo2 } from 'lucide-react';
import { ButtonAction, AUTO_LOCALE, DEFAULT_DATE_SETTINGS, LOCAL_TIME_ZONE } from '@wadeck-app/dsl-ui';
import { TopBarPopover } from '../layout/topbar/TopBarPopover.js';
import { Choice } from './DateChoice.js';
import { useDateSettingsControl } from './DateFormatContext.js';
import { Preview } from './DatePreview.js';

// Each language is named in itself, so it can be found whatever the current one is.
const LOCALES: Array<[string, string]> = [
  ['en-GB', 'English (UK): 24/10/2026, 24h'],
  ['en-US', 'English (US): 10/24/2026, 12h'],
  ['fr-FR', 'Fran\u00e7ais (France)'],
  ['de-DE', 'Deutsch (Deutschland)'],
  ['es-ES', 'Espa\u00f1ol (Espa\u00f1a)'],
  ['it-IT', 'Italiano (Italia)'],
  ['nl-NL', 'Nederlands (Nederland)'],
  ['pt-PT', 'Portugu\u00eas (Portugal)'],
  [AUTO_LOCALE, 'The language of the browser'],
];

// Whatever the browser knows, plus the two shortcuts; a stored value that is in none of them stays selectable.
function timeZoneOptions(current: string): Array<[string, string]> {
  const computer = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const named = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  const shortcuts: Array<[string, string]> = [
    [LOCAL_TIME_ZONE, `This computer (${computer})`],
    ['UTC', 'UTC'],
  ];
  const known = new Set([LOCAL_TIME_ZONE, 'UTC', ...named]);
  return [...shortcuts, ...(known.has(current) ? [] : ([[current, current]] as Array<[string, string]>)), ...named.filter((z) => z !== 'UTC').map((z): [string, string] => [z, z])];
}

// The date and time settings of the user: a popover under its button of the top bar, like the other controls there (theme, versions, PIN), applied everywhere at once and kept in this browser.
export function DateSettingsButton(): React.ReactElement {
  const { settings, reset, customized } = useDateSettingsControl();
  return (
    <TopBarPopover icon={<CalendarClock size={14} />} label="Date and time settings">
      <div className="w-96 max-w-[calc(100vw-2rem)]">
        <h3 className="mb-1 text-sm font-semibold text-content">Date and time</h3>
        <p className="mb-3 text-sm text-muted">How every date of the app is shown, in the tables, widgets, charts and logs. It is saved in this browser.</p>
        <div className="space-y-2">
          <Choice label="Language" field="locale" options={settings.locale !== AUTO_LOCALE && !LOCALES.some(([v]) => v === settings.locale) ? [[settings.locale, settings.locale], ...LOCALES] : LOCALES} />
          <Choice
            label="Format"
            field="preset"
            options={[
              ['locale', 'The conventions of the language'],
              ['iso', 'ISO 8601: 2026-10-24 18:38'],
            ]}
          />
          <Choice
            label="Clock"
            field="hourCycle"
            disabled={settings.preset === 'iso'}
            options={[
              ['auto', 'As the language does'],
              ['24h', '24 hours'],
              ['12h', '12 hours (AM/PM)'],
            ]}
          />
          <Choice label="Time zone" field="timeZone" options={timeZoneOptions(settings.timeZone)} />
          <Choice
            label="First day of the week"
            field="weekStart"
            options={[
              ['auto', 'As the language does'],
              ['monday', 'Monday'],
              ['sunday', 'Sunday'],
              ['saturday', 'Saturday'],
            ]}
          />
          <Choice
            label="Weekday names"
            field="weekdayStyle"
            options={[
              ['narrow', 'Initial (M T W)'],
              ['short', 'Short (Mon Tue Wed)'],
              ['long', 'Full (Monday)'],
            ]}
          />
        </div>
        <Preview settings={settings} />
        <div className="mt-3 flex justify-end">
          <ButtonAction
            label={`Default settings (${DEFAULT_DATE_SETTINGS.locale}, local time)`}
            variant="secondary"
            size="xs"
            icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
            disabled={!customized}
            disabledReason="Already on the default settings"
            onClick={reset}
          />
        </div>
      </div>
    </TopBarPopover>
  );
}
