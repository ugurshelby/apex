import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next-intl', () => ({
  useLocale: () => 'tr',
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ href, children, className }: { href: string; children?: unknown; className?: string }) =>
    createElement('a', { href, className }, children as never),
}));

import {
  REGULATION_ERAS,
  RegulationErasPanel,
  getTimelineRailInsetPercent,
} from '@/components/glossary/RegulationErasPanel';

describe('RegulationErasPanel', () => {
  it('computes exact center-to-center rail inset for an equal-column grid', () => {
    expect(getTimelineRailInsetPercent(6)).toBeCloseTo(50 / 6, 6);
    expect(getTimelineRailInsetPercent(4)).toBe(12.5);
    expect(getTimelineRailInsetPercent(0)).toBe(0);
  });

  it('renders an equal-column timeline with centered rail inset and all six era tabs', () => {
    const html = renderToStaticMarkup(createElement(RegulationErasPanel));

    expect(html).toContain('grid-cols-6');
    expect(html).toContain(`left:${String(50 / REGULATION_ERAS.length)}%`);
    expect(html).toContain(`right:${String(50 / REGULATION_ERAS.length)}%`);

    for (const era of REGULATION_ERAS) {
      expect(html).toContain(`>${String(era.year)}</span>`);
    }

    // Defaults to 2022 ground-effect era
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('2022: Venturi Tünelleri');
    expect(html).toContain('/machinery/redbull-rb19');
  });

  it('keeps the two-step story spine aligned inside the card without negative outer clipping', () => {
    const html = renderToStaticMarkup(createElement(RegulationErasPanel));

    // Inset spine (ml-3 + pl-7) with centered 24px step badges (-left-[2.5rem] = -(28px + 12px) = -40px = -2.5rem)
    expect(html).toContain('ml-3 mt-6 flex flex-col gap-5 border-l border-white/[0.12] pl-7');
    expect(html).toContain('-left-[2.5rem]');
    expect(html).not.toContain('-left-[2.2rem]');
  });
});
