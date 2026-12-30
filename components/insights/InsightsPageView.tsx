import { PageShell } from '@/components/layout/BentoGrid';
import type { DriverCar } from '@/lib/insights/schema';
import { DriverDuelExplorer } from './DriverDuelExplorer';
import { DriverSkillPlot } from './DriverSkillPlot';
import { EraSharesChart } from './EraSharesChart';
import { formatInteger, trimInsightsForClient } from './helpers';
import { InsightsOpening } from './InsightsOpening';
import { MethodologySection } from './MethodologySection';
import type {
  DuelLabels,
  InsightsTranslator,
  SkillPlotLabels,
} from './types';

interface InsightsPageViewProps {
  data: DriverCar;
  locale: string;
  t: InsightsTranslator;
  initialDuelPair?: [string, string];
}

export function buildInsightsClientLabels(
  t: InsightsTranslator,
  data: DriverCar,
  locale: string,
): { skillLabels: SkillPlotLabels; duelLabels: DuelLabels } {
  const lastSeason = data.meta.seasons[1];
  return {
    skillLabels: {
      eyebrow: t('skill.eyebrow'),
      title: t('skill.title'),
      subtitle: t('skill.subtitle'),
      tabCurrent: t('skill.tabCurrent', { season: lastSeason }),
      tabAllTime: t('skill.tabAllTime'),
      tabListAria: t('skill.tabListAria'),
      overlapSummary: t('skill.overlapSummary', {
        start: '{start}',
        end: '{end}',
      }),
      noOverlapSummary: t('skill.noOverlapSummary'),
      axisAverage: t('skill.axisAverage'),
      axisCaption: t('skill.axisCaption'),
      legendDot: t('skill.legendDot'),
      legendInterval: t('skill.legendInterval'),
      hoverHint: t('skill.hoverHint'),
      detailYears: t('skill.detailYears'),
      detailStarts: t('skill.detailStarts'),
      detailWins: t('skill.detailWins'),
      detailInterval: t('skill.detailInterval'),
      detailPBest: t('skill.detailPBest', { pct: '{pct}' }),
      detailPBestSmall: t('skill.detailPBestSmall'),
      rankHeader: t('skill.rankHeader'),
      driverHeader: t('skill.driverHeader'),
      skillHeader: t('skill.skillHeader'),
      tableCaption: t('skill.tableCaption'),
    },
    duelLabels: {
      eyebrow: t('duel.eyebrow'),
      title: t('duel.title'),
      subtitle: t('duel.subtitle', {
        count: formatInteger(data.meta.largestComponentDrivers, locale),
      }),
      driverALabel: t('duel.driverALabel'),
      driverBLabel: t('duel.driverBLabel'),
      searchPlaceholder: t('duel.searchPlaceholder'),
      swapLabel: t('duel.swapLabel'),
      noMatch: t('duel.noMatch'),
      resultHeadline: t('duel.resultHeadline', {
        driverA: '{driverA}',
        driverB: '{driverB}',
        pctA: '{pctA}',
      }),
      equalCarsNote: t('duel.equalCarsNote'),
      driverMeta: t('duel.driverMeta', {
        from: '{from}',
        to: '{to}',
        starts: '{starts}',
        wins: '{wins}',
      }),
      sameDriverTitle: t('duel.sameDriverTitle'),
      sameDriverBody: t('duel.sameDriverBody', { name: '{name}' }),
      unknownDriverTitle: t('duel.unknownDriverTitle'),
      unknownDriverBody: t('duel.unknownDriverBody', {
        ids: '{ids}',
        count: '{count}',
      }),
      chainHeading: t('duel.chainHeading'),
      chainSteps: t('duel.chainSteps', { steps: '{steps}' }),
      chainSingleStep: t('duel.chainSingleStep'),
      noPathTitle: t('duel.noPathTitle'),
      noPathBody: t('duel.noPathBody', {
        driverA: '{driverA}',
        driverB: '{driverB}',
      }),
      chainRacesTitle: t('duel.chainRacesTitle', { races: '{races}' }),
      urlHint: t('duel.urlHint'),
    },
  };
}

export function InsightsPageView({
  data,
  locale,
  t,
  initialDuelPair,
}: InsightsPageViewProps) {
  const { skillPlot, duel } = trimInsightsForClient(data);
  const { skillLabels, duelLabels } = buildInsightsClientLabels(t, data, locale);

  return (
    <PageShell>
      <InsightsOpening data={data} locale={locale} t={t} />
      <EraSharesChart
        eras={data.eras}
        bootstrap={data.meta.bootstrap}
        locale={locale}
        t={t}
      />
      <DriverSkillPlot data={skillPlot} locale={locale} labels={skillLabels} />
      <DriverDuelExplorer
        data={duel}
        locale={locale}
        labels={duelLabels}
        initialPair={initialDuelPair}
      />
      <MethodologySection data={data} locale={locale} t={t} />
    </PageShell>
  );
}
