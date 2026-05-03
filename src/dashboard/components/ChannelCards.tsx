import type { ChannelSummary } from '../../types';

export function ChannelCards({ channels }: { channels: ChannelSummary[] }) {
  return (
    <section className="channel-grid">
      {channels.map((channel) => (
        <article className="panel channel-card" key={channel.platform}>
          <div className="channel-heading">
            <span>{channel.platform.toUpperCase()}</span>
            <strong>{channel.verdict}</strong>
          </div>
          <p>{channel.strength}</p>
          <small>{channel.weakness}</small>
        </article>
      ))}
    </section>
  );
}
