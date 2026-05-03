import type { ReportInput } from '../../types';
import { onboardingSteps, startupChecklist } from '../../local-app-data';

export function DesktopControlPanel({
  activeMode,
  reportInput,
}: {
  activeMode: 'startup' | 'refresh' | 'onboard';
  reportInput: ReportInput;
}) {
  return (
    <section className="panel preview-panel">
      <div className="section-tag">Desktop Local Control</div>
      <h2>Built to run from your desktop, not a complicated ops stack.</h2>
      <p>
        The goal is simple: one easy local start-up flow for you, and a lightweight workspace
        setup only when a new brand comes in.
      </p>

      <div className="preview-state" data-stage={activeMode}>
        <div className="preview-strip">
          <span>Active workspace</span>
          <strong>Example workspace</strong>
        </div>
        <div className="preview-strip">
          <span>Connected channels</span>
          <strong>{reportInput.meta.platforms.length}</strong>
        </div>
        <div className="preview-strip">
          <span>Last reporting window</span>
          <strong>{reportInput.meta.period.days} days</strong>
        </div>
      </div>

      <div className="command-stack">
        {startupChecklist.map((item) => (
          <article className="command-card" key={item.label}>
            <span>{item.label}</span>
            <code>{item.command}</code>
            <small>{item.note}</small>
          </article>
        ))}
      </div>

      <div className="payload-card onboarding-card">
        <div className="payload-header">
          <span>New brand onboarding</span>
          <small>Only when needed</small>
        </div>
        <ol className="onboarding-list">
          {onboardingSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
    </section>
  );
}
