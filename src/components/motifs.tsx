import type { SVGProps } from "react";

type MotifProps = SVGProps<SVGSVGElement>;

/** Compact shamsa mark: two rotated squares enclosing a ring and central dot. */
export function Emblem(props: MotifProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <rect x="8.5" y="8.5" width="23" height="23" />
      <rect x="8.5" y="8.5" width="23" height="23" transform="rotate(45 20 20)" />
      <circle cx="20" cy="20" r="7.6" />
      <circle cx="20" cy="20" r="1.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Eight-petal rosette used as a section or folio mark. */
export function Rosette(props: MotifProps) {
  const rotations = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {rotations.map((angle) => (
        <path
          key={angle}
          d="M24 10c-3.2 4.6-3.3 10 0 14.4 3.3-4.4 3.2-9.8 0-14.4Z"
          transform={`rotate(${angle} 24 24)`}
        />
      ))}
      <circle cx="24" cy="24" r="2.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Corner ornament for framed manuscript plates; rotate into each corner with CSS. */
export function CornerMotif(props: MotifProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M1.5 34.5V11C1.5 5.75 5.75 1.5 11 1.5h23.5" />
      <path d="M6 29V13a7 7 0 0 1 7-7h16" opacity="0.55" />
      <path d="M12.5 12.5 17 8l4.5 4.5L17 17Z" fill="currentColor" stroke="none" />
    </svg>
  );
}
