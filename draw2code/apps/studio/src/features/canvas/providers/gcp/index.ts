import type { GroupTemplate, ProviderDefinition } from '../types';

const g = (name: string, slug: string, opts: Partial<GroupTemplate> = {}): GroupTemplate => ({
  id: `gcp:${slug}`,
  provider: 'gcp',
  name,
  strokeColor: '#5F6368',
  fillColor: '#F1F3F4',
  fontColor: '#3C4043',
  size: [250, 170],
  ...opts,
});

/** Google Cloud diagrams use soft filled zones rather than outlined boxes. */
export const GCP_GROUPS: GroupTemplate[] = [
  g('Google Cloud', 'cloud', { iconId: 'other-products/my-cloud', fillColor: '#FFFFFF', strokeColor: '#4285F4', size: [430, 290] }),
  g('Project', 'project', { iconId: 'other-products/project', fillColor: '#F8F9FA', size: [380, 250] }),
  g('Region', 'region', { fillColor: '#E8F0FE', strokeColor: '#4285F4', dashed: true, size: [340, 220] }),
  g('Zone', 'zone', { fillColor: '#FEF7E0', strokeColor: '#FBBC04', dashed: true, size: [300, 220] }),
  g('VPC network', 'vpc', { iconId: 'networking/virtual-private-cloud', fillColor: '#E6F4EA', strokeColor: '#34A853', size: [310, 190] }),
  g('Subnet', 'subnet', { fillColor: '#FFFFFF', strokeColor: '#34A853', dashed: true, size: [240, 180] }),
];

export const gcp: ProviderDefinition = {
  id: 'gcp',
  title: 'Google Cloud',
  shortTitle: 'GCP',
  accent: '#4285F4',
  groups: GCP_GROUPS,
  groupForIcon: () => undefined,
};
