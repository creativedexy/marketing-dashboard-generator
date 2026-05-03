import type { KeyMetrics } from '../../types';

const metricCards = (metrics: KeyMetrics) => [
  { label: 'Spend', value: `${metrics.total_spend.currency} ${metrics.total_spend.value}`, delta: metrics.total_spend.delta_pct, direction: metrics.total_spend.direction },
  { label: 'Conversions', value: metrics.total_conversions.value, delta: metrics.total_conversions.delta_pct, direction: metrics.total_conversions.direction },
  { label: 'Blended CPA', value: `${metrics.blended_cpa.currency} ${metrics.blended_cpa.value}`, delta: metrics.blended_cpa.delta_pct, direction: metrics.blended_cpa.direction },
  { label: 'Engagement Rate', value: metrics.overall_engagement_rate.value, delta: metrics.overall_engagement_rate.delta_pct, direction: metrics.overall_engagement_rate.direction },
];

export function MetricRow({ metrics }: { metrics: KeyMetrics }) {
  return (
    <section className="metric-row">
      {metricCards(metrics).map((metric) => (
        <article className="panel metric-card" key={metric.label}>
          <span className="metric-label">{metric.label}</span>
          <strong>{metric.value}</strong>
          <small className="metric-delta" data-direction={metric.direction ?? 'flat'}>
            {metric.delta === null ? 'No prior period' : `${metric.delta > 0 ? '+' : ''}${metric.delta}%`}
          </small>
        </article>
      ))}
      <article className="panel metric-highlight">
        <span className="metric-label">Operator readout</span>
        <p>{metrics.highlight}</p>
      </article>
    </section>
  );
}
