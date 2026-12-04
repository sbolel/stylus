export let parserlib, stylusLang;

export const {importScripts} = global;
const BUNDLES = new Map([
  ['parserlib.js', 'parserlib'],
  ['stylus-lang.js', 'stylus'],
  ['csslint.js', 'CSSLint'],
  ['stylelint.js', 'stylelint'],
  ['less.js', 'less'],
]);

export function load(file, name) {
  if (!BUNDLES.has(file) || BUNDLES.get(file) !== name)
    throw new Error('Unsupported worker bundle');
  importScripts(file);
  return global[name];
}

export const loadParserlib = () =>
  (parserlib = load('parserlib.js', 'parserlib'));
export const loadStylusLang = () =>
  (stylusLang = load('stylus-lang.js', 'stylus'));
