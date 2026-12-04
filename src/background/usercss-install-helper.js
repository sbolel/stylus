import {DNR_ID_INSTALLER, updateDynamicRules} from '@/js/dnr';

export function toggleUrlInstaller() {
  if (__.MV3) return updateDynamicRules(undefined, [DNR_ID_INSTALLER]);
}
