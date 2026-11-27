/** The 2×2 checker mark from the design board. */
export function LogoMark({ inverted = false }: { inverted?: boolean }) {
  const on = inverted ? 'bg-inverse' : 'bg-surface';
  return (
    <span
      className={`grid size-7 grid-cols-2 overflow-hidden rounded-lg ${inverted ? 'bg-surface' : 'bg-inverse'}`}
      aria-hidden
    >
      <span className={on} />
      <span />
      <span />
      <span className={on} />
    </span>
  );
}
