import { describe, expect, it } from 'vitest';
import { normaliseDetailed, normaliseMany } from './index';

describe('normalise browser file bytes', () => {
  it('accepts ArrayBuffer input and keeps canonical rows for browser workspace creation', () => {
    const csv = [
      'Date,Impressions (organic),Unique impressions (organic),Clicks (organic),Reactions (organic),Comments (organic),Shares (organic),Post ID',
      '2026-04-12,1000,800,50,80,10,5,Launch Post',
    ].join('\n');

    const result = normaliseDetailed(new TextEncoder().encode(csv), 'GBP', 'linkedin.csv');

    expect(result.success).toBe(true);

    if (!result.success) {
      return;
    }

    expect(result.fileName).toBe('linkedin.csv');
    expect(result.platform).toBe('linkedin');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      content_id: 'li_launch_post',
      impressions: 1000,
      reach: 800,
      clicks: 50,
      engagements: 95,
    });
    expect(result.data.totals.engagements).toBe(95);
  });

  it('combines multiple browser uploads into one compact report input', () => {
    const linkedinCsv = [
      'Date,Impressions (organic),Unique impressions (organic),Clicks (organic),Reactions (organic),Comments (organic),Shares (organic),Post ID',
      '2026-04-12,1000,800,50,80,10,5,Launch Post',
    ].join('\n');
    const metaCsv = [
      'Date,Amount spent,Impressions,Reach,Link clicks,Post engagement,Ad name',
      '2026-04-13,25.50,2000,1500,90,180,Meta Launch',
    ].join('\n');

    const result = normaliseMany([
      { name: 'linkedin.csv', bytes: new TextEncoder().encode(linkedinCsv) },
      { name: 'meta.csv', bytes: new TextEncoder().encode(metaCsv) },
    ]);

    expect(result.success).toBe(true);

    if (!result.success) {
      return;
    }

    expect(result.files).toHaveLength(2);
    expect(result.data.meta.platforms).toEqual(['linkedin', 'meta']);
    expect(result.data.totals.impressions).toBe(3000);
    expect(result.data.totals.engagements).toBe(275);
    expect(result.data.by_platform.linkedin?.impressions).toBe(1000);
    expect(result.data.by_platform.meta?.cost).toBe(25.5);
  });
});
