import { render, screen } from '@testing-library/react';
import { ReportHeader } from './ReportHeader';

describe('ReportHeader', () => {
  it('renders the supplied headline and summary', () => {
    render(
      <ReportHeader
        headline={{
          title: 'Signal is trending in the right direction.',
          summary: 'Short summary for the reporting header.',
          sentiment: 'positive',
        }}
      />,
    );

    expect(screen.getByText('Signal is trending in the right direction.')).toBeInTheDocument();
    expect(screen.getByText('Short summary for the reporting header.')).toBeInTheDocument();
  });
});
