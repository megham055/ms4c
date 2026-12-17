import { describe, expect, it } from 'vitest';
import { createGraph } from '../../src/features/canvas/graph/createGraph';
import { graphToRecords, recordsToGraph } from '../../src/features/canvas/graph/serialize';
import type { CellRecord } from '../../src/features/canvas/model/types';

const records: CellRecord[] = [
  { id: 'g1', kind: 'group', label: 'VPC', style: { strokeColor: '#8C4FFF' }, provider: 'aws', template: 'aws:vpc',
    bounds: { x: 0, y: 0, width: 400, height: 300 } },
  { id: 'r1', kind: 'icon', parent: 'g1', label: 'EC2', style: { shape: 'image', image: '/old.svg' }, provider: 'aws',
    iconId: 'compute/amazon-ec2', bounds: { x: 40, y: 60, width: 56, height: 56 },
    properties: { instanceType: 't3.medium', env: 'prod' } },
  { id: 'r2', kind: 'icon', parent: 'g1', label: 'RDS', style: { shape: 'image', image: '/old.svg' }, provider: 'aws',
    iconId: 'databases/amazon-rds', bounds: { x: 240, y: 60, width: 56, height: 56 } },
  { id: 's1', kind: 'stroke', label: '', style: { strokeColor: '#2B4C7E', strokeWidth: 3 },
    bounds: { x: 10, y: 320, width: 200, height: 40 }, points: [[0, 0.5], [0.5, 1], [1, 0]] },
  { id: 't1', kind: 'text', label: 'Production', style: {}, bounds: { x: 420, y: 10, width: 120, height: 24 } },
  { id: 'e1', kind: 'edge', parent: 'g1', label: 'SQL', style: { endArrow: 'block' }, source: 'r1', target: 'r2',
    waypoints: [[170, 40]], properties: { port: '5432' } },
];

describe('graph serialization', () => {
  it('round-trips records through a live maxGraph model', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const graph = createGraph(host);
    recordsToGraph(graph, records, (_p, id) => `/icons/aws/${id}.svg`);
    const out = graphToRecords(graph);
    expect(out.map((r) => r.id)).toEqual(records.map((r) => r.id));
    const ec2 = out.find((r) => r.id === 'r1')!;
    expect(ec2).toMatchObject({ parent: 'g1', label: 'EC2', bounds: { x: 40, y: 60, width: 56, height: 56 } });
    // Icon images are re-resolved from the catalog on load.
    expect(ec2.style.image).toBe('/icons/aws/compute/amazon-ec2.svg');
    expect(out.find((r) => r.id === 's1')).toMatchObject({ kind: 'stroke', points: [[0, 0.5], [0.5, 1], [1, 0]] });
    expect(ec2.properties).toEqual({ instanceType: 't3.medium', env: 'prod' });
    expect(out.find((r) => r.id === 'r2')!.properties).toBeUndefined();
    expect(out.find((r) => r.id === 'e1')!.properties).toEqual({ port: '5432' });
    expect(out.find((r) => r.id === 'e1')).toMatchObject({ source: 'r1', target: 'r2', label: 'SQL', parent: 'g1', waypoints: [[170, 40]] });
    graph.destroy();
  });

  it('skips edges whose ends are missing', () => {
    const host = document.createElement('div');
    const graph = createGraph(host);
    recordsToGraph(graph, [{ id: 'e', kind: 'edge', label: '', style: {}, source: 'x', target: 'y' }]);
    expect(graphToRecords(graph)).toEqual([]);
    graph.destroy();
  });

  it('keeps drawn arrows with free ends, and attached ones', () => {
    const host = document.createElement('div');
    const graph = createGraph(host);
    const records: CellRecord[] = [
      { id: 'n1', kind: 'shape', shape: 'square', label: '', style: {}, bounds: { x: 0, y: 0, width: 80, height: 80 } },
      { id: 'a1', kind: 'edge', label: '', style: { endArrow: 'block' }, arrow: 'single',
        sourcePoint: [200, 40], targetPoint: [360, 40] },
      { id: 'a2', kind: 'edge', label: 'sync', style: {}, arrow: 'double', source: 'n1', targetPoint: [300, 200] },
    ];
    recordsToGraph(graph, records);
    const out = graphToRecords(graph);
    expect(out.find((r) => r.id === 'a1')).toMatchObject({ arrow: 'single', sourcePoint: [200, 40], targetPoint: [360, 40] });
    const a2 = out.find((r) => r.id === 'a2')!;
    expect(a2).toMatchObject({ arrow: 'double', source: 'n1', targetPoint: [300, 200] });
    expect(a2).not.toHaveProperty('sourcePoint');
    graph.destroy();
  });
});
