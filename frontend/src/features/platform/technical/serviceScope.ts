import { putJson } from '../api';
import type { ScannerRiskThread } from '../types';

export async function assignFinding(
  risk: ScannerRiskThread,
  workspaceId: string,
  serviceModuleId: string,
  existing: boolean,
  note = 'Selected while planning a fix.'
) {
  if (!workspaceId || !serviceModuleId) throw Error('Choose a workspace and service.');
  if (risk.workspaceId && risk.workspaceId !== workspaceId)
    throw Error('Remove this finding from its current workspace before moving it.');
  if (!risk.updatedAt) throw Error('Reload this finding before assigning it.');
  const payload = {
    serviceModuleId,
    expectedUpdatedAt: risk.updatedAt,
    addService: !existing,
    note,
  };
  const result = await putJson<ScannerRiskThread, typeof payload>(
    '/workspaces/' + workspaceId + '/findings/' + risk.id + '/assignment',
    payload
  );
  if (
    result.id !== risk.id ||
    result.workspaceId !== workspaceId ||
    result.recommendedModule?.id !== serviceModuleId
  )
    throw Error('Finding inclusion not confirmed.');
}
