import type { ReportInput } from '../../types';

export function ReportMeta({ meta }: { meta: ReportInput['meta'] }) {
  return (
    <section className="panel report-meta">
      <div>
        <span className="section-tag">Reporting window</span>
        <strong>
          {meta.period.from} to {meta.period.to}
        </strong>
      </div>
      <div>
        <span className="section-tag">Platforms</span>
        <strong>{meta.platforms.join(' · ')}</strong>
      </div>
      <div>
        <span className="section-tag">Warnings</span>
        <strong>{meta.warnings?.length ? meta.warnings.join(' · ') : 'No data quality issues'}</strong>
      </div>
    </section>
  );
}
