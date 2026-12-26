// The invite-only owner demo has a narrower gateway than a full installation.
// These flags only describe available controls. The API still checks each request.
const limited = process.env.NEXT_PUBLIC_OWNER_DEMO === 'true';
export const privateEngageEnabled = () =>
  process.env.NEXT_PUBLIC_ENVIRONMENT === 'staging' ||
  (process.env.NEXT_PUBLIC_OWNER_DEMO === 'true' && process.env.NEXT_PUBLIC_INVITE_ONLY === 'true');
export const demoCapabilities = {
  productAnalysis: !limited,
  profileEditing: !limited,
  publicLinks: !limited,
  evidenceFiles: !limited,
  findingsOnlyImport: limited,
  repeatChecks: !limited,
  opportunityRefresh: !limited,
};
