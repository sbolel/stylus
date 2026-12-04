import '@/js/browser';
import {kNone, pSync} from '@/js/consts';
import * as prefs from '@/js/prefs';
import {disconnected} from '@/js/sync-util';
import {NOP} from '@/js/util';
import {bgBusy} from './common';

const status = Object.freeze({state: disconnected});

bgBusy.then(async () => {
  await browser.alarms.clear('syncNow').catch(NOP);
  if (prefs.__values[pSync] !== kNone) prefs.set(pSync, kNone);
});

export const getStatus = () => status;
export const getDriveOptions = async () => ({});
export const putDoc = NOP;
export const remove = NOP;
