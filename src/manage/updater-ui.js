import {$create} from '@/js/dom';
import {messageBox} from '@/js/dom-util';
import {API} from '@/js/msg-api';
import {chromeLocal} from '@/js/storage-util';
import {t} from '@/js/util';

/** @type {MessageBox} */
let uiLog;

export default async function UpdateHistory(show, el, selector) {
  if (!show) {
    await uiLog?.close();
    uiLog = null;
    return;
  }
  const log = $create(selector);
  let scroller, toggler;
  let deleted = false;
  const [lines = [], states] = await Promise.all([
    chromeLocal.getValue('updateLog'),
    API.updater.getStates(),
  ]);
  const logText = lines.join('\n');
  await messageBox.show({
    title: t('updateCheckHistory'),
    className: 'center-dialog',
    contents: log,
    blockScroll: true,
    buttons: [
      t('confirmOK'),
      logText && {textContent: t('confirmDelete'), onclick: deleteHistory},
    ],
    onshow: logText && (function (box) {
      uiLog = this;
      scroller = box._body;
      scroller.tabIndex = 0;
      setTimeout(() => scroller.focus());
      scrollToBottom();

      box._buttons.$('button').after(
        // TODO: add a <template> or a common function to create such controls
        $create('label', [
          toggler = $create('input', {type: 'checkbox', checked: true, onchange: toggleSkipped}),
          t('manageOnlyUpdates'),
        ]));

      // eslint-disable-next-line secure-coding/no-redos-vulnerable-regex
      toggler.rxRemoveNOP = new RegExp(
        '^[^#]*(' +
        Object.keys(states)
          .filter(k => k.startsWith('SAME_'))
          .map(k => states[k])
          .join('|') +
        ').*\r?\n', 'gm');
      toggler.onchange();
    }),
  });

  function scrollToBottom() {
    scroller.scrollTop = 1e9;
  }

  function calcScrollRatio() {
    return (scroller.scrollTop + scroller.clientHeight) / scroller.scrollHeight;
  }

  function toggleSkipped() {
    if (deleted) {
      return;
    }
    const scrollRatio = calcScrollRatio();
    log.textContent = !this.checked ? logText : logText.replace(this.rxRemoveNOP, '');
    if (Math.abs(scrollRatio - calcScrollRatio()) > .1) {
      scroller.scrollTop = scrollRatio * scroller.scrollHeight - scroller.clientHeight;
    }
  }

  function deleteHistory() {
    if (deleted) {
      chromeLocal.set({updateLog: logText.split('\n')});
      setTimeout(scrollToBottom);
    } else {
      chromeLocal.remove('updateLog');
      log.textContent = '';
    }
    deleted = !deleted;
    toggler.onchange();
    this.textContent = t(deleted ? 'undo' : 'confirmDelete');
  }
}
