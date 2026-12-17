import type { ProviderId } from '../model/types';
import { aws } from './aws';
import { azure } from './azure';
import { gcp } from './gcp';
import type { GroupTemplate, ProviderDefinition } from './types';

export type { GroupTemplate, ProviderDefinition } from './types';

export const PROVIDERS: Record<ProviderId, ProviderDefinition> = { aws, azure, gcp };
export const PROVIDER_ORDER: ProviderId[] = ['aws', 'azure', 'gcp'];

const templates = new Map<string, GroupTemplate>(
  PROVIDER_ORDER.flatMap((p) => PROVIDERS[p].groups.map((t) => [t.id, t] as const)),
);

export function groupTemplate(id: string | undefined): GroupTemplate | undefined {
  return id ? templates.get(id) : undefined;
}

/** Generic container that belongs to no provider. */
export const GENERIC_GROUP: GroupTemplate = {
  id: 'generic:box',
  provider: 'aws',
  name: 'Group',
  strokeColor: '#8A94A6',
  fillColor: 'none',
  fontColor: '#4A5568',
  dashed: true,
  size: [320, 220],
};
