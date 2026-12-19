/**
 * App logo: a hand-drawn JSON page with a folded corner, drawn in the orange primary color on a
 * transparent background.
 * Same artwork as the favicon in index.html.
 */
export function Logo({ size = 28, className = 'logo' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="5.5 4.5 23 24" aria-hidden="true" className={className}>
      <g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7.6 7.4L19.4 6.5Q23.2 8 25.4 10.6Q27 17.4 26.6 24.6Q18.4 24.9 10.4 26.9Q9.5 16.8 7.6 7.4Z" />
        <path d="M19.4 6.5Q21.2 9.2 21 12Q23.1 11 25.4 10.6" />
      </g>
      <text
        x="17.6"
        y="20.4"
        fill="currentColor"
        fontSize="4.5"
        fontWeight="800"
        textAnchor="middle"
        transform="rotate(-7 17.4 19)"
        fontFamily="'Geist Variable', ui-sans-serif, system-ui, sans-serif"
      >
        JSON
      </text>
    </svg>
  );
}
