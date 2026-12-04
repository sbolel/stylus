/** Don't use this file in content script context! */
import './browser';
import {_execute} from './msg';
import {apiHandler, apiSendProxy, apiSendProxyDebugLog} from './msg-api';
import {createPortProxy, initRemotePort} from './port';
import {workerPath} from './urls';

const navSW = __.MV3 && __.ENTRY !== 'sw' && navigator.serviceWorker;
export const swController = __.MV3 && __.ENTRY !== 'sw' && navSW.controller;
const workerApiPrefix = 'worker.';
let workerProxy;
if (__.MV3 && !__.IS_BG) {
  initRemotePort.call(_execute, {ports: [new BroadcastChannel('sw')]}, /*silent*/true);
}
if (!__.IS_BG) {
  apiHandler.apply = async (path, ...args) => {
    if (!path.startsWith(workerApiPrefix)) return apiSendProxy(path, ...args);
    if (__.DEBUG) apiSendProxyDebugLog(path, args);
    if (args[0] instanceof Event) args[0] = 'Event';
    workerProxy ??= createPortProxy(workerPath);
    return workerProxy[path.slice(workerApiPrefix.length)](...args);
  };
}
