import { PageShell } from '@/components/layout/BentoGrid';
import type { SystemReport } from '@/lib/health/report';
import { SystemFailureModes } from './SystemFailureModes';
import { SystemHeader, type SystemTranslator } from './SystemHeader';
import { SystemJobsSection } from './SystemJobsSection';
import { SystemPipelineDiagram } from './SystemPipelineDiagram';
import { SystemSourcesSection } from './SystemSourcesSection';
import { SystemStorageSection } from './SystemStorageSection';

interface SystemPageViewProps {
  report: SystemReport;
  locale: string;
  t: SystemTranslator;
}

export function SystemPageView({ report, locale, t }: SystemPageViewProps) {
  return (
    <PageShell>
      <SystemHeader report={report} t={t} />
      <SystemPipelineDiagram report={report} t={t} />
      <SystemJobsSection report={report} locale={locale} t={t} />
      <SystemSourcesSection report={report} locale={locale} t={t} />
      <SystemStorageSection report={report} locale={locale} t={t} />
      <SystemFailureModes t={t} />
    </PageShell>
  );
}
