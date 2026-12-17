import { describe, expect, it } from 'vitest';
import { absoluteBounds, findProviderConflicts, fitBeside } from '../../src/features/canvas/model/rules';
import type { CellRecord } from '../../src/features/canvas/model/types';

const b = (x: number, y: number, width = 56, height = 56) => ({ x, y, width, height });
const awsVpc: CellRecord = { id: 'vpc', kind: 'group', label: 'VPC', style: {}, provider: 'aws', template: 'aws:vpc', bounds: b(100, 100, 400, 300) };
const icon = (id: string, provider: 'aws' | 'azure' | 'gcp', bounds: ReturnType<typeof b>, parent?: string): CellRecord =>
  ({ id, kind: 'icon', label: id, style: {}, provider, iconId: 'x/y', bounds, parent });

describe('provider boundary rule', () => {
  it('allows a resource inside its own provider container', () => {
    expect(findProviderConflicts([awsVpc, icon('ec2', 'aws', b(20, 40), 'vpc')])).toEqual([]);
  });

  it('flags a resource of another provider inside the container', () => {
    const c = findProviderConflicts([awsVpc, icon('vm', 'azure', b(20, 40), 'vpc')]);
    expect(c).toEqual([{ cellId: 'vm', cellProvider: 'azure', containerId: 'vpc', containerProvider: 'aws' }]);
  });

  it('flags overlap by position even at top level', () => {
    expect(findProviderConflicts([awsVpc, icon('bq', 'gcp', b(480, 380))])).toHaveLength(1);
  });

  it('allows a foreign resource outside the boundary', () => {
    expect(findProviderConflicts([awsVpc, icon('vm', 'azure', b(520, 100))])).toEqual([]);
  });

  it('flags foreign resources nested in a plain group inside the container', () => {
    const plain: CellRecord = { id: 'g', kind: 'group', label: 'Group', style: {}, parent: 'vpc', bounds: b(10, 30, 200, 150) };
    expect(findProviderConflicts([awsVpc, plain, icon('vm', 'azure', b(10, 10), 'g')])).toHaveLength(1);
  });

  it('flags overlapping containers of different providers', () => {
    const rg: CellRecord = { id: 'rg', kind: 'group', label: 'RG', style: {}, provider: 'azure', bounds: b(450, 350, 300, 200) };
    expect(findProviderConflicts([awsVpc, rg])).toHaveLength(2);
  });

  it('ignores ink, text and plain groups', () => {
    const recs: CellRecord[] = [
      awsVpc,
      { id: 't', kind: 'text', label: 'note', style: {}, bounds: b(120, 120) },
      { id: 's', kind: 'stroke', label: '', style: {}, bounds: b(120, 120), points: [[0, 0], [1, 1]] },
      { id: 'g', kind: 'group', label: 'Group', style: {}, bounds: b(90, 90, 500, 400) },
    ];
    expect(findProviderConflicts(recs)).toEqual([]);
  });

  it('resolves nested bounds to page coordinates', () => {
    expect(absoluteBounds([awsVpc, icon('ec2', 'aws', b(20, 40), 'vpc')]).get('ec2')).toEqual(b(120, 140));
  });
});

describe('fitBeside (hybrid layouts)', () => {
  const azure = b(500, 0, 300, 300);

  it('keeps the desired box when nothing is in the way', () => {
    expect(fitBeside(b(0, 0, 400, 250), { x: 20, y: 20 }, [azure])).toEqual(b(0, 0, 400, 250));
  });

  it('trims the box to stop short of a boundary on its right', () => {
    expect(fitBeside(b(0, 0, 720, 480), { x: 20, y: 20 }, [azure])).toEqual(b(0, 0, 480, 480));
  });

  it('trims from the left when the boundary is left of the drop point', () => {
    expect(fitBeside(b(700, 0, 400, 200), { x: 900, y: 20 }, [b(0, 0, 750, 300)])).toEqual(b(770, 0, 330, 200));
  });

  it('refuses a drop inside another provider boundary', () => {
    expect(fitBeside(b(600, 50, 300, 200), { x: 620, y: 70 }, [azure])).toBeNull();
  });

  it('refuses when the free space is too small', () => {
    expect(fitBeside(b(400, 0, 400, 300), { x: 420, y: 20 }, [azure])).toBeNull();
  });
});
