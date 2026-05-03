import type { ReportInput } from '../../types';

export function ReportPreviewPanel({
  activeStage,
  reportInput,
}: {
  activeStage: 'upload' | 'confirm' | 'generate';
  reportInput: ReportInput;
}) {
  return (
    <section className="panel preview-panel">
      <div className="section-tag">Stage A / Stage B handoff</div>
      <h2>Human review stays at the centre of the flow.</h2>
      <p>
        This side of the scaffold is where the upload summary, fingerprint detection, and compact
        payload preview live before any model call happens.
      </p>

      <div className="preview-state" data-stage={activeStage}>
        <div className="preview-strip">
          <span>Detected platforms</span>
          <strong>{reportInput.meta.platforms.length}</strong>
        </div>
        <div className="preview-strip">
          <span>Reporting window</span>
          <strong>{reportInput.meta.period.days} days</strong>
        </div>
        <div className="preview-strip">
          <span>Top content items</span>
          <strong>{reportInput.top_content.length}</strong>
        </div>
      </div>

      <div className="payload-card">
        <div className="payload-header">
          <span>Preview payload</span>
          <small>Estimated tiny JSON envelope</small>
        </div>
        <pre>{JSON.stringify(reportInput, null, 2)}</pre>
      </div>
    </section>
  );
}
