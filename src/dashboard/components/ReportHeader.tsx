import type { Headline } from '../../types';

const sentimentLabel: Record<Headline['sentiment'], string> = {
  positive: 'Positive signal',
  negative: 'Needs attention',
  neutral: 'Stable',
  mixed: 'Mixed read',
};

export function ReportHeader({ headline }: { headline: Headline }) {
  return (
    <section className="panel report-header">
      <div className="sentiment-pill" data-sentiment={headline.sentiment}>
        {sentimentLabel[headline.sentiment]}
      </div>
      <h2>{headline.title}</h2>
      <p>{headline.summary}</p>
    </section>
  );
}
