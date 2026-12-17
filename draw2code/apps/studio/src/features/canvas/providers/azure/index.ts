import type { GroupTemplate, ProviderDefinition } from '../types';

const AZURE_BLUE = '#0078D4';

const g = (name: string, slug: string, iconId: string, opts: Partial<GroupTemplate> = {}): GroupTemplate => ({
  id: `azure:${slug}`,
  provider: 'azure',
  name,
  iconId,
  strokeColor: AZURE_BLUE,
  fillColor: 'none',
  fontColor: '#243A5E',
  size: [250, 170],
  ...opts,
});

export const AZURE_GROUPS: GroupTemplate[] = [
  g('Management group', 'management-group', 'general/management-groups', { size: [460, 300], strokeColor: '#5C2D91' }),
  g('Subscription', 'subscription', 'general/subscriptions', { size: [420, 280], strokeColor: '#FFB900', fontColor: '#7A5A00' }),
  g('Resource group', 'resource-group', 'general/resource-groups', { dashed: true, size: [360, 230] }),
  g('Region', 'region', 'general/region-management', { dashed: true, size: [380, 240], strokeColor: '#50E6FF', fontColor: '#0B556A' }),
  g('Virtual network', 'vnet', 'networking/virtual-networks', { fillColor: '#F2F8FD', size: [310, 190] }),
  g('Subnet', 'subnet', 'networking/subnet', { dashed: true, fillColor: '#FFFFFF', size: [240, 180], strokeColor: '#50E6FF' }),
];

export const azure: ProviderDefinition = {
  id: 'azure',
  title: 'Microsoft Azure',
  shortTitle: 'Azure',
  accent: AZURE_BLUE,
  groups: AZURE_GROUPS,
  groupForIcon: () => undefined,
};
