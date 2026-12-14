export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 select-none" aria-label="MODUS.LEADS">
      <span className="grid size-7 place-items-center rounded-[8px] bg-lime text-carbon">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 18V7l8 7 8-7v11" />
        </svg>
      </span>
      {!compact && (
        <span className="font-semibold tracking-[-0.01em] text-[15px]">
          MODUS<span className="text-lime">.</span>
          <span className="text-muted font-medium">LEADS</span>
        </span>
      )}
    </span>
  );
}
