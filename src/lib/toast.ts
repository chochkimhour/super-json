import { create } from 'zustand';

export type ToastTone = 'success' | 'info' | 'warn' | 'error' | 'ai';

export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  body?: string;
  action?: { label: string; run: () => void };
}

interface ToastStore {
  toasts: Toast[];
  dismiss: (id: number) => void;
}

const MAX_VISIBLE = 3;
let nextId = 1;
const timers = new Map<number, number>();

export const useToasts = create<ToastStore>((set, get) => ({
  toasts: [],
  dismiss: (id) => {
    window.clearTimeout(timers.get(id));
    timers.delete(id);
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));

/** Show a short notification. Toasts with an action stay longer so there is time to click it. */
export function toast(t: Omit<Toast, 'id'>, ms?: number): number {
  const id = nextId++;
  const { toasts, dismiss } = useToasts.getState();
  // A toast with the same title replaces the older one instead of stacking.
  const kept = toasts.filter((x) => x.title !== t.title);
  for (const x of toasts) if (!kept.includes(x)) window.clearTimeout(timers.get(x.id));
  useToasts.setState({ toasts: [...kept, { ...t, id }].slice(-MAX_VISIBLE) });
  const life = ms ?? (t.action ? 7000 : t.tone === 'error' ? 6000 : 3200);
  timers.set(id, window.setTimeout(() => dismiss(id), life));
  return id;
}

/** Keep a toast on screen while the pointer is over it. */
export function holdToast(id: number, hold: boolean) {
  window.clearTimeout(timers.get(id));
  if (!hold) timers.set(id, window.setTimeout(() => useToasts.getState().dismiss(id), 2000));
}
