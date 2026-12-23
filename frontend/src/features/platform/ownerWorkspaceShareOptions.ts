import { appleColors } from './PlatformComponents';
import type { ProductShareAudience, ProductShareSection } from './types';

export const shareSectionOptions: Array<{
  value: ProductShareSection;
  label: string;
  detail: string;
  sensitive?: boolean;
}> = [
  {
    value: 'PRODUCT_SUMMARY',
    label: 'Product summary',
    detail: 'Name, stage, and public owner summary.',
  },
  {
    value: 'LAUNCH_STATUS',
    label: 'Launch status',
    detail: 'Status and summary recorded in this report.',
  },
  {
    value: 'SELECTED_SERVICES',
    label: 'Services in the report',
    detail: 'Service names, including recommendations.',
  },
  {
    value: 'TEAM_STATUS',
    label: 'Team status',
    detail: 'Participant count, without names or contact details.',
  },
  {
    value: 'FINDINGS_SUMMARY',
    label: 'Findings summary',
    detail: 'Number of risks listed, without individual findings.',
    sensitive: true,
  },
  {
    value: 'EVIDENCE_SUMMARY',
    label: 'Evidence summary',
    detail: 'Counts only, without files or private evidence.',
    sensitive: true,
  },
];

export const shareAudienceOptions: Array<{
  value: ProductShareAudience;
  label: string;
  detail: string;
  accent: string;
}> = [
  {
    value: 'PUBLIC_SUMMARY',
    label: 'Public summary',
    detail: 'Anyone with the link can see only the selected safe summary sections.',
    accent: appleColors.green,
  },
  {
    value: 'REGISTERED_VIEWERS',
    label: 'Registered viewers',
    detail: 'A label only. This does not require sign-in.',
    accent: appleColors.cyan,
  },
  {
    value: 'INVITED_VIEWERS',
    label: 'Invited viewers',
    detail: 'A label only. Anyone with the link can still read it.',
    accent: appleColors.purple,
  },
  {
    value: 'INTERNAL_ONLY',
    label: 'Internal only',
    detail: 'Creates an owner-tracked link that is not available on the public share route.',
    accent: appleColors.amber,
  },
];

export const shareExpiryOptions = [
  { value: 'none', label: 'No expiry' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: 'custom', label: 'Custom date' },
] as const;

export type ShareExpiryMode = (typeof shareExpiryOptions)[number]['value'];
export type ShareAudienceOption = (typeof shareAudienceOptions)[number];
export type ShareSectionOption = (typeof shareSectionOptions)[number];
