import type { ProviderId } from '../model/types';

/**
 * A container a provider draws around resources (VPC, resource group, project...).
 * Colors follow each provider's published diagram guidance where it has one.
 */
export interface GroupTemplate {
  /** Globally unique, "<provider>:<name>". */
  id: string;
  provider: ProviderId;
  name: string;
  /** Manifest icon id drawn in the top-left corner, if the provider ships one. */
  iconId?: string;
  strokeColor: string;
  fillColor: string;
  fontColor: string;
  dashed?: boolean;
  /** Default size when dropped. */
  size: [number, number];
}

export interface ProviderDefinition {
  id: ProviderId;
  title: string;
  shortTitle: string;
  /** Accent used in the palette tab and for new edges drawn from this provider's icons. */
  accent: string;
  /** Group containers offered at the top of the palette. */
  groups: GroupTemplate[];
  /** Palette icon ids that should drop as a group container instead of a plain icon. */
  groupForIcon(iconId: string): GroupTemplate | undefined;
}
