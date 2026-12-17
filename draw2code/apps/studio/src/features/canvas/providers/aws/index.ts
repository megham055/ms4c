import type { GroupTemplate, ProviderDefinition } from '../types';

const g = (
  name: string,
  slug: string,
  strokeColor: string,
  opts: Partial<GroupTemplate> = {},
): GroupTemplate => ({
  id: `aws:${slug}`,
  provider: 'aws',
  name,
  iconId: `groups/${slug}`,
  strokeColor,
  fillColor: 'none',
  fontColor: strokeColor,
  size: [250, 170],
  ...opts,
});

/** AWS group colors from the AWS Architecture Icons deck guidance. */
export const AWS_GROUPS: GroupTemplate[] = [
  g('AWS Cloud', 'aws-cloud', '#232F3E', { size: [430, 290] }),
  g('AWS Account', 'aws-account', '#E7157B', { size: [410, 260] }),
  g('Region', 'region', '#00A4A6', { dashed: true, size: [380, 240] }),
  g('VPC', 'virtual-private-cloud-vpc', '#8C4FFF', { size: [340, 200] }),
  g('Public subnet', 'public-subnet', '#7AA116', { fillColor: '#F2F6E8', size: [260, 200] }),
  g('Private subnet', 'private-subnet', '#00A4A6', { fillColor: '#E6F6F7', size: [260, 200] }),
  g('Auto Scaling group', 'auto-scaling-group', '#ED7100', { dashed: true, size: [240, 160] }),
  g('Corporate data center', 'corporate-data-center', '#7D8998', { size: [320, 220] }),
  g('EC2 instance contents', 'ec2-instance-contents', '#ED7100', { size: [240, 160] }),
  g('Spot Fleet', 'spot-fleet', '#ED7100', { size: [240, 160] }),
  g('Server contents', 'server-contents', '#7D8998', { size: [240, 160] }),
  g('IoT Greengrass deployment', 'aws-iot-greengrass-deployment', '#7AA116', { size: [280, 180] }),
];

const byIcon = new Map(AWS_GROUPS.map((t) => [t.iconId!, t]));

export const aws: ProviderDefinition = {
  id: 'aws',
  title: 'Amazon Web Services',
  shortTitle: 'AWS',
  accent: '#FF9900',
  groups: AWS_GROUPS,
  groupForIcon: (iconId) => byIcon.get(iconId),
};
