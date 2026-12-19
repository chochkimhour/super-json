/**
 * The AI icon: one large sparkle, a small sparkle and a dot, balanced on a 24px grid so it stays
 * crisp from 14px (tabs, buttons) up to the welcome badge.
 * `AiGlyph` is one color (currentColor) and drops in where a lucide icon would; `AiBadge` is the
 * colored tile used for the assistant's avatar.
 */
export function AiGlyph({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M9.5 5.5Q10.9 12.1 17.5 13.5Q10.9 14.9 9.5 21.5Q8.1 14.9 1.5 13.5Q8.1 12.1 9.5 5.5Z" fill="currentColor" />
      <path d="M18 2Q18.6 5.4 22 6Q18.6 6.6 18 10Q17.4 6.6 14 6Q17.4 5.4 18 2Z" fill="currentColor" />
      <circle cx="19.5" cy="18.5" r="1.6" fill="currentColor" opacity="0.7" />
    </svg>
  );
}

export function AiBadge({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`ai-badge ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <AiGlyph size={Math.round(size * 0.6)} />
    </span>
  );
}
