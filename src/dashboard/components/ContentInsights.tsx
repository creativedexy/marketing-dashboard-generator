import type { ContentInsightsBlock } from '../../types';

export function ContentInsights({ insights }: { insights: ContentInsightsBlock }) {
  return (
    <section className="panel content-panel">
      <div className="section-tag">Content insights</div>
      <h3>{insights.top_performer.content_id}</h3>
      <p>{insights.top_performer.why}</p>
      <dl className="insight-list">
        <div>
          <dt>Pattern</dt>
          <dd>{insights.pattern}</dd>
        </div>
        <div>
          <dt>Watch-out</dt>
          <dd>{insights.watch_out}</dd>
        </div>
      </dl>
    </section>
  );
}
