import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { useStore } from '../store';
import { toast } from '../lib/toast';

/**
 * A short guided tour over the real interface. Each step points at an element marked with
 * data-tour="<target>"; steps whose element isn't on screen (e.g. a closed panel) are skipped.
 */
interface Step {
  target: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    target: 'map',
    title: 'Your JSON as a map',
    body: 'Each card is an object or array, and its rows are the fields inside. Lines start at a row and go to the card it opens. Click a card for details, double-click to fold it.',
  },
  {
    target: 'levels',
    title: 'Choose how deep to look',
    body: 'Show 1, 2, 3… levels below the root, or All. Start small on big files, then go deeper.',
  },
  {
    target: 'ruler',
    title: 'Every level is labeled',
    body: 'Shaded bands mark each level, and this strip names them with a card count. Click a name to open the map down to that level.',
  },
  {
    target: 'search',
    title: 'Find anything',
    body: 'Search words and values, or type a path like $.orders[*].total. Shortcut: press /',
  },
  {
    target: 'tabs',
    title: 'Structure, results, details and AI',
    body: 'Structure shows counts and every field. Search lists matches. Details shows the selected card. AI answers questions.',
  },
  {
    target: 'open',
    title: 'Load your own data',
    body: 'Open a .json file, drop one anywhere on the page, or paste into the editor. Examples has sample data to play with.',
  },
  {
    target: 'ai',
    title: 'Optional AI helper',
    body: 'Add a free Gemini key here. The light inside shows the status: grey is off, teal is ready, and it pulses while the AI is working.',
  },
  {
    target: 'help',
    title: 'Help is always here',
    body: 'Open the guide any time with this button or the ? key. It has more tips, all shortcuts and what is new.',
  },
];

const PAD = 6;
const CARD_W = 320;
const GAP = 14;

/** The visible element for a step (phones and desktops can mark different buttons with the same target). */
function find(target: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth) return el;
  }
  return null;
}

export function Tour() {
  const on = useStore((s) => s.tourOn);
  return on ? <TourRun /> : null;
}

function TourRun() {
  const setTour = useStore((s) => s.setTour);
  // Pick the steps after the screen settles (starting the tour closes any open drawer).
  const [steps, setSteps] = useState<Step[] | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setSteps(STEPS.filter((s) => find(s.target))), 60);
    return () => window.clearTimeout(t);
  }, []);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [view, setView] = useState({ w: window.innerWidth, h: window.innerHeight });
  const nextRef = useRef<HTMLButtonElement>(null);
  const step = steps?.[i];
  const last = steps !== null && i === steps.length - 1;
  const count = steps?.length ?? 0;

  const finish = useCallback(
    (done: boolean) => {
      setTour(false);
      if (done) toast({ tone: 'success', title: 'You are ready to go', body: 'Press ? any time to open the guide.' });
    },
    [setTour],
  );

  // Follow the target while it moves (panels animating, window resizing).
  useEffect(() => {
    if (!step) return;
    const measure = () => {
      const el = find(step.target);
      setRect(el ? el.getBoundingClientRect() : null);
      setView({ w: window.innerWidth, h: window.innerHeight });
    };
    measure();
    const t = window.setInterval(measure, 250);
    window.addEventListener('resize', measure);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('resize', measure);
    };
  }, [step]);

  useEffect(() => {
    nextRef.current?.focus();
  }, [i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(false);
      else if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, count - 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish, count]);

  useEffect(() => {
    if (steps !== null && !steps.length) finish(false);
  }, [steps, finish]);

  if (!step) return null;

  // Spotlight around the target, and the card next to it (below, above, or inside for big targets).
  const hole = rect
    ? { left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }
    : { left: view.w / 2, top: view.h / 2, width: 0, height: 0 };
  const cardW = Math.min(CARD_W, view.w - 24);
  const cardH = 210;
  let top: number;
  if (hole.top + hole.height + GAP + cardH < view.h) top = hole.top + hole.height + GAP;
  else if (hole.top - GAP - cardH > 0) top = hole.top - GAP - cardH;
  else top = Math.max(12, hole.top + hole.height / 2 - cardH / 2);
  const left = Math.min(Math.max(12, hole.left + hole.width / 2 - cardW / 2), view.w - cardW - 12);

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="tour-hole" style={hole} aria-hidden="true" />
      <div className="tour-card" style={{ top, left, width: cardW }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-primary uppercase">
            Step {i + 1} of {count}
          </span>
          <button className="btn btn-ghost btn-sm icon-btn" onClick={() => finish(false)} aria-label="End tour" title="End tour (Esc)">
            <X size={14} />
          </button>
        </div>
        <div key={i} className="tour-text">
          <h2 id="tour-title" className="text-[15px] font-semibold text-ink">
            {step.title}
          </h2>
          <p className="text-[13px] leading-relaxed text-muted">{step.body}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex flex-1 gap-1" aria-hidden="true">
            {steps!.map((_, n) => (
              <span key={n} className={`tour-dot ${n === i ? 'is-on' : n < i ? 'is-done' : ''}`} />
            ))}
          </div>
          {i > 0 && (
            <button className="btn btn-sm" onClick={() => setI(i - 1)}>
              <ArrowLeft size={13} /> Back
            </button>
          )}
          <button ref={nextRef} className="btn btn-primary btn-sm" onClick={() => (last ? finish(true) : setI(i + 1))}>
            {last ? (
              <>
                <Check size={13} /> Done
              </>
            ) : (
              <>
                Next <ArrowRight size={13} />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
