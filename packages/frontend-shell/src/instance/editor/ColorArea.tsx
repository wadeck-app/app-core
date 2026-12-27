import React, { useEffect, useRef, useState } from 'react';
import { Slider } from '@wadeck-app/dsl-ui';
import { hexToHsv, hsvToHex, type Hsv } from '../model/colorSpace.js';

const STEP = 0.02;
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

// The visual picker: a square of saturation (left to right) and brightness (bottom to top) at the chosen hue, and a hue slider.
// The hue is kept here because a gray or a black has none to be read back from the hex.
export function ColorArea({ value, onChange }: { value: string; onChange: (hex: string) => void }): React.ReactElement {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const areaRef = useRef<HTMLDivElement>(null);
  // The hex was changed from outside (typed, a preset): follow it, unless it is what this picker just produced.
  useEffect(() => {
    if (hsvToHex(hsv) !== hsvToHex(hexToHsv(value))) {
      setHsv(hexToHsv(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commit = (next: Hsv): void => {
    setHsv(next);
    onChange(hsvToHex(next));
  };
  const fromPointer = (e: React.PointerEvent): void => {
    const box = (areaRef.current as HTMLDivElement).getBoundingClientRect();
    commit({ ...hsv, s: clamp((e.clientX - box.left) / box.width), v: 1 - clamp((e.clientY - box.top) / box.height) });
  };
  const onKey = (e: React.KeyboardEvent): void => {
    const move: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, STEP], ArrowDown: [0, -STEP] };
    const delta = move[e.key];
    if (delta !== undefined) {
      e.preventDefault();
      commit({ ...hsv, s: clamp(hsv.s + delta[0]), v: clamp(hsv.v + delta[1]) });
    }
  };

  return (
    <div data-color-area className="space-y-2">
      <div
        ref={areaRef}
        role="slider"
        tabIndex={0}
        aria-label="Saturation and brightness"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={`Saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            fromPointer(e);
          }
        }}
        className="relative h-32 w-full cursor-crosshair touch-none rounded-md border border-border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        style={{ backgroundColor: `hsl(${Math.round(hsv.h)} 100% 50%)`, backgroundImage: 'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)' }}
      >
        <span aria-hidden="true" className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]" style={{ left: `${hsv.s * 100}%`, bottom: `${hsv.v * 100}%` }} />
      </div>
      <Slider label="Hue" min={0} max={360} step={1} value={Math.round(hsv.h)} onChange={(h) => commit({ ...hsv, h })} />
    </div>
  );
}
