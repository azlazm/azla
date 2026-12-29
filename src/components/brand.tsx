/** The AZLA mark: a camera carrying an "A", inside a speech bubble. The only place it is drawn in the app. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className={`shrink-0 fill-foreground ${className}`}>
      <path d="M14 3H34A11 11 0 0 1 45 14V28A11 11 0 0 1 34 39H18L6 46V34.5A11 11 0 0 1 3 28V14A11 11 0 0 1 14 3Z" />
      <rect x="9" y="12" width="21" height="18" rx="4.5" className="fill-background" />
      <path d="M32.5 18.5L39 14.5V27.5L32.5 23.5Z" className="fill-background stroke-background" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M14.5 26.5L19.5 15.5L24.5 26.5M16.8 22.8H22.2" fill="none" className="stroke-foreground" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
