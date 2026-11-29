import type { CSSProperties, ReactNode } from 'react';

type Span = 4 | 5 | 6 | 7 | 8 | 12;

const SPAN: Record<Span, string> = {
  4: 'col-span-1 md:col-span-4 lg:col-span-4',
  5: 'col-span-1 md:col-span-8 lg:col-span-5',
  6: 'col-span-1 md:col-span-4 lg:col-span-6',
  7: 'col-span-1 md:col-span-8 lg:col-span-7',
  8: 'col-span-1 md:col-span-8 lg:col-span-8',
  12: 'col-span-1 md:col-span-8 lg:col-span-12',
};

/**
 * Bento card (apex-design.md §5.3). Subtle atmospheric tint driven by --card-ambient,
 * 1px translucent glass rim, top specular hairline, and responsive card padding.
 */
export function BentoCard({
  span = 4,
  children,
  className = '',
  as: Tag = 'section',
  interactive = false,
  deferred = false,
  ambientColor,
  captureId,
}: {
  span?: Span;
  children: ReactNode;
  className?: string;
  as?: 'section' | 'article' | 'div';
  interactive?: boolean;
  deferred?: boolean;
  /** Optional team or session accent colour seeding the subtle atmospheric gradient. */
  ambientColor?: string;
  /** Optional identifier for deterministic screenshot tooling. */
  captureId?: string;
}) {
  return (
    <Tag
      data-capture={captureId}
      style={ambientColor ? ({ '--card-ambient': ambientColor } as CSSProperties) : undefined}
      className={[
        SPAN[span],
        'apex-data-card group relative rounded-[var(--radius-lg)] p-5 md:p-6 lg:p-[var(--card-pad-md)]',
        interactive
          ? 'transition-[transform,opacity,border-color,box-shadow] duration-150 ease-out will-change-transform hover:-translate-y-0.5 hover:border-white/20 active:scale-[0.985]'
          : '',
        deferred ? 'bento-deferred' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {interactive ? (
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 z-10 h-0.5 origin-left scale-x-0 bg-accent transition-transform duration-150 ease-out group-hover:scale-x-100"
        />
      ) : null}
      <div className="relative z-10 flex h-full flex-col">{children}</div>
    </Tag>
  );
}
