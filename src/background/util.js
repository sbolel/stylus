import {createPortProxy} from '@/js/port';
import {workerPath} from '@/js/urls';
import offscreen from './offscreen';

/** @return {WindowClient[]} */
export const getWindowClients = () => self.clients.matchAll({
  includeUncontrolled: true,
  type: 'window',
});

/** @type {WorkerAPI} */
export const worker = __.MV3
  ? createPortProxy(() => offscreen.getWorkerPort(workerPath), {lock: workerPath})
  : createPortProxy(workerPath);

export {patchCsp, patchCspMetaTag} from './host-csp';
