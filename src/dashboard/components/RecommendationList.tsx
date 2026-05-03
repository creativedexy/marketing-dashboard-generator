import type { Recommendation } from '../../types';

export function RecommendationList({ recommendations }: { recommendations: Recommendation[] }) {
  return (
    <section className="panel recommendation-panel">
      <div className="section-tag">Next actions</div>
      <div className="recommendation-list">
        {recommendations.map((recommendation) => (
          <article className="recommendation-card" key={recommendation.priority}>
            <header>
              <span>Priority {recommendation.priority}</span>
              <small>{recommendation.effort} effort</small>
            </header>
            <h3>{recommendation.action}</h3>
            <p>{recommendation.rationale}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
