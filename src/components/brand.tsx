import clsx from "clsx";

export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      className={clsx(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[9px] border border-accent/30 bg-gradient-to-br from-accent/25 via-accent/10 to-transparent",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" width={size * 0.58} height={size * 0.58} aria-hidden="true">
        <path
          d="M5 5.5h6.5a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h11"
          fill="none"
          stroke="#34D399"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="5" cy="5.5" r="1.6" fill="#34D399" />
        <circle cx="19" cy="17.5" r="1.6" fill="#34D399" />
      </svg>
    </span>
  );
}
