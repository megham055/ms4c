import { describe, expect, it } from 'vitest';
import { IconCatalog, type ProviderManifest } from '../../src/features/canvas/icons/catalog';
import { wrapLabel } from '../../src/features/canvas/graph/labels';

const manifest: ProviderManifest = {
  provider: 'aws',
  title: 'AWS',
  fetchedAt: '',
  sources: [],
  license: { url: '', note: '' },
  count: 4,
  categories: [
    { id: 'analytics', name: 'Analytics', icons: [{ id: 'analytics/os', name: 'Amazon OpenSearch Dashboards', kind: 'service', path: 'analytics/os.svg' }] },
    {
      id: 'databases', name: 'Databases', icons: [
        { id: 'databases/rds', name: 'Amazon RDS', kind: 'service', path: 'databases/rds.svg' },
        { id: 'databases/aurora', name: 'Amazon Aurora', kind: 'service', path: 'databases/aurora.svg' },
      ],
    },
    { id: 'compute', name: 'Compute', icons: [{ id: 'compute/ec2', name: 'Amazon EC2', kind: 'service', path: 'compute/ec2.svg' }] },
  ],
};

describe('icon catalog', () => {
  const catalog = new IconCatalog({ aws: manifest });

  it('resolves icon urls by provider and id', () => {
    expect(catalog.url('aws', 'compute/ec2')).toBe('/icons/aws/compute/ec2.svg');
    expect(catalog.url('aws', 'nope')).toBeUndefined();
    expect(catalog.url('azure', 'compute/ec2')).toBeUndefined();
  });

  it('ranks word-prefix matches above substring matches', () => {
    const result = catalog.search('aws', 'rds');
    expect(result[0].icons[0].name).toBe('Amazon RDS');
    expect(result.flatMap((c) => c.icons).map((i) => i.name)).toContain('Amazon OpenSearch Dashboards');
  });

  it('matches category names', () => {
    const names = catalog.search('aws', 'databases').flatMap((c) => c.icons.map((i) => i.name));
    expect(names).toEqual(['Amazon Aurora', 'Amazon RDS']);
  });

  it('returns all categories for an empty query', () => {
    expect(catalog.search('aws', '  ')).toHaveLength(3);
  });
});

describe('wrapLabel', () => {
  it('wraps on word boundaries', () => {
    expect(wrapLabel('Amazon OpenSearch Service Dashboards', 18)).toBe('Amazon OpenSearch\nService Dashboards');
  });

  it('caps the number of lines with an ellipsis', () => {
    const out = wrapLabel('one two three four five six seven eight nine ten', 8, 2);
    expect(out.split('\n')).toHaveLength(2);
    expect(out.endsWith('…')).toBe(true);
  });
});
