import { useRef } from 'react';

interface Props {
  /** Current width of the panel being resized. */
  width: number;
  min: number;
  max: number;
  /** +1 when dragging right grows the panel (left panel), -1 when it shrinks it (right panel). */
  sign: 1 | -1;
  defaultWidth: number;
  label: string;
  onChange: (w: number) => void;
}

/** Drag handle between panels. Double-click resets; arrow keys nudge. */
export function Resizer({ width, min, max, sign, defaultWidth, label, onChange }: Props) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const clamp = (w: number) => Math.round(Math.min(max, Math.max(min, w)));

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      className="resizer"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, w: width };
        e.currentTarget.setPointerCapture(e.pointerId);
        document.body.classList.add('is-resizing');
      }}
      onPointerMove={(e) => {
        if (start.current) onChange(clamp(start.current.w + sign * (e.clientX - start.current.x)));
      }}
      onPointerUp={() => {
        start.current = null;
        document.body.classList.remove('is-resizing');
      }}
      onDoubleClick={() => onChange(defaultWidth)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onChange(clamp(width - sign * 20));
        if (e.key === 'ArrowRight') onChange(clamp(width + sign * 20));
      }}
    />
  );
}
