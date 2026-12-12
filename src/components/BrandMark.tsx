import Image from "next/image";

type BrandMarkProps = {
  compact?: boolean;
  className?: string;
};

export function BrandMark({ compact = false, className = "" }: BrandMarkProps) {
  return (
    <div className={`flex min-w-0 items-center gap-2 sm:gap-3 ${className}`}>
      <div className="brand-image relative h-10 w-10 shrink-0 overflow-hidden rounded-md sm:h-12 sm:w-12">
        <Image
          src="/brand/logo-mark.png"
          alt="Denominated logo"
          fill
          sizes="48px"
          className="object-cover"
          priority
        />
      </div>
      {!compact && (
        <div className="min-w-0">
          <div className="brand-word whitespace-nowrap text-xl font-medium leading-none text-[var(--text-primary)] sm:text-2xl">
            Denominated
          </div>
          <div className="brand-tag mt-1 text-xs text-[var(--accent-text)]">
            Measure life in purchasing power.
          </div>
        </div>
      )}
    </div>
  );
}
