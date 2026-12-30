import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type {
  OperationsRoadmapEntry,
  RoadmapWindow,
} from '@/domain/operations-roadmap';

import { OperationsRoadmap } from './operations-roadmap';

const window: RoadmapWindow = {
  preset: '30d',
  start: '2026-01-01',
  end: '2026-01-30',
};

const tripEntry: OperationsRoadmapEntry = {
  id: 'trip-example',
  sourceId: 'example',
  itemType: 'trips',
  kind: 'bar',
  start: '2026-01-01',
  end: '2026-01-01',
  title: 'KABC–KDEF',
  description:
    '2026-01-01 · PIC: Captain Example · Trip_Check: Not ready. Inspection overlap.',
  status: 'notReady',
  conflictSourceIds: ['inspection-example'],
};

const maintenanceEntry: OperationsRoadmapEntry = {
  id: 'maintenance-example',
  sourceId: 'maintenance-example',
  itemType: 'maintenance',
  kind: 'bar',
  start: '2026-01-08',
  end: '2026-01-09',
  title: 'Annual inspection',
  description: 'Scheduled downtime · Facility: Test hangar.',
  status: 'caution',
  conflictSourceIds: ['trip-example'],
};

const documentEntry: OperationsRoadmapEntry = {
  id: 'document-example',
  sourceId: 'document-example',
  itemType: 'documents',
  kind: 'milestone',
  start: '2026-01-15',
  end: '2026-01-15',
  title: 'Insurance certificate expires',
  description: 'Required for flight · Expires 2026-01-15 · Due soon.',
  status: 'dueSoon',
  conflictSourceIds: [],
};

const pilotValidityEntry: OperationsRoadmapEntry = {
  id: 'pilot-validity-example',
  sourceId: 'pilot-example',
  itemType: 'pilotValidity',
  kind: 'milestone',
  start: '2026-01-22',
  end: '2026-01-22',
  title: 'Captain Example · Medical',
  description: 'Advisory estimate · Valid through 2026-01-22 · Caution.',
  status: 'caution',
  pilotId: 'pilot-example',
  conflictSourceIds: [],
};

function expectCompactCard(
  accessibleName: string,
  title: string,
  date: string,
  omittedText: readonly (string | RegExp)[],
) {
  const card = screen.getByRole('article', { name: accessibleName });

  expect(within(card).getByText(title)).toHaveClass('text-sm', 'font-semibold');
  expect(within(card).getByText(date)).toHaveClass('text-xs');
  omittedText.forEach((text) => {
    expect(within(card).queryByText(text)).not.toBeInTheDocument();
  });
}

describe('OperationsRoadmap', () => {
  it('shows only titles and dates on compact Gantt cards without links', () => {
    render(
      <OperationsRoadmap
        entries={[tripEntry, maintenanceEntry, documentEntry, pilotValidityEntry]}
        filter={{ itemTypes: ['trips', 'maintenance', 'documents', 'pilotValidity'] }}
        onItemTypesChange={() => undefined}
        onPilotChange={() => undefined}
        onWindowPresetChange={() => undefined}
        pilots={[]}
        window={window}
      />,
    );

    expectCompactCard('KABC–KDEF. Jan 1, 2026.', 'KABC–KDEF', 'Jan 1, 2026', [
      'Gantt bar',
      /PIC: Captain Example/,
      'Not ready',
      'Roadmap conflict: overlaps scheduled maintenance downtime.',
    ]);
    expectCompactCard(
      'Annual inspection. Jan 8, 2026 through Jan 9, 2026.',
      'Annual inspection',
      'Jan 8, 2026 through Jan 9, 2026',
      [
        'Gantt bar',
        'Scheduled downtime · Facility: Test hangar.',
        'Caution',
        'Roadmap conflict: overlaps scheduled maintenance downtime.',
      ],
    );
    expectCompactCard(
      'Insurance certificate expires. Jan 15, 2026.',
      'Insurance certificate expires',
      'Jan 15, 2026',
      [
        'Timeline milestone',
        'Required for flight · Expires 2026-01-15 · Due soon.',
        'Due soon',
      ],
    );
    expectCompactCard(
      'Captain Example · Medical. Jan 22, 2026.',
      'Captain Example · Medical',
      'Jan 22, 2026',
      [
        'Timeline milestone',
        'Advisory estimate · Valid through 2026-01-22 · Caution.',
        'Caution',
      ],
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
