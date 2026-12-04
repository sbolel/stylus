import {MF_ICON, ownId} from '@/js/util-webext';

export function renderTargetIcons(what, valueSel, valueProp) {
  const roots = what.forEach ? what : [what];
  for (const root of roots) {
    for (const el of root.matches?.('.target') ? [root] : root.$$('.target')) {
      const value = valueSel ? el.$(valueSel)[valueProp] : el.textContent;
      if (value !== ownId && !value?.startsWith(chrome.runtime.getURL(''))) continue;
      let img = el.$('img');
      if (!img) el.prepend(img = $tag('img'));
      img.src = MF_ICON;
    }
  }
}
