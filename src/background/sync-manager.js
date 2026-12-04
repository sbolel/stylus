import '@/js/browser';
import {kNone, pSync} from '@/js/consts';
import * as prefs from '@/js/prefs';
import {disconnected} from '@/js/sync-util';
import {NOP} from '@/js/util';
import {bgBusy} from './common';

const status = Object.freeze({state: disconnected});

async function scrubStorage(area, prefix) {
  const all = await area?.get(null).catch(NOP);
  const keys = all ? Object.keys(all).filter(k => k.startsWith(prefix)) : [];
  if (keys.length) await area.remove(keys).catch(NOP);
}

bgBusy.then(async () => {
  await browser.alarms.clear('syncNow').catch(NOP);
  await scrubStorage(browser.storage?.local, 'sync/state/');
  await scrubStorage(browser.storage?.sync, 'secure/sync/');
  if (prefs.__values[pSync] !== kNone) prefs.set(pSync, kNone);
});

export const getStatus = () => status;
export const getDriveOptions = async () => ({});
export const putDoc = NOP;
export const remove = NOP;
