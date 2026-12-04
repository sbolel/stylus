import {FROM_CSS} from '@/js/style-util';
import {load, loadParserlib, parserlib} from './util';

/** @type {import('less')} */
let less;

export default function preLess(code, metaStr, vars, sections) {
  let resolve, reject;
  less ||= load('less.js', 'less');
  less.render(code, {
    javascriptEnabled: false,
    math: 'parens-division',
    modifyVars: vars && Object.fromEntries(Object.keys(vars).map(k => ['@' + k, vars[k].value])),
  }, (err, ...res) => err
    ? reject ? reject(err) : (reject = err)
    : resolve ? resolve(res) : (resolve = res));
  if (reject) throw reject;
  if (resolve) extractSectionsFromLess(...resolve, metaStr, sections);
  else return new Promise((ok, ko) => { resolve = ok; reject = ko; })
    .then(res => extractSectionsFromLess(...res, metaStr, sections));
}

function extractSectionsFromLess({css}, docs, metaStr, sections) {
  let v;
  let prevEnd = 0;
  for (let [cmt, prelude, body, start, end] of docs) {
    if (cmt && cmt !== metaStr)
      body = cmt + '\n' + body;
    // Global code before the current section
    v = css.slice(prevEnd, start - cmt.length - (css.charCodeAt(start - 1) === 10))
      .replace(metaStr, '').trim();
    if (v)
      sections.push({code: v});
    const sec = {code: body};
    if (prelude && (prelude = Array.isArray(v = prelude.value) ? v : [prelude])) {
      for (let i = 0, node, k, quote; i < prelude.length; i++) {
        node = prelude[i];
        k = (node.name || node.type || '').toLowerCase();
        v = node.value;
        if (k === 'keyword' // bug in less for url-prefix(unquoted)
        ? (k = FROM_CSS[v]) && (node = prelude[++i]) &&
          (v = node.value) && v[0] === '(' && v.endsWith(')') && (v = v.slice(1, -1))
        : typeof v !== 'string'
          && (k = FROM_CSS[k])
          && (v ||= node.args?.[0])
          && typeof ({quote} = v, v = v.value) === 'string') {
          // TODO: use parserlib.Token.string to decode CSS escapes
          (sec[k] ||= []).push(quote ? v.replace(/\\\\/g, '\\') : v);
        }
      }
    }
    sections.push(sec);
    prevEnd = end;
  }
  // Global code at the end
  if ((v = css.slice(prevEnd).replace(metaStr, '').trim()))
    sections.push({code: v});

  // Less emits ordinary CSS imports verbatim. Check each section independently because
  // @-moz-document bodies become top-level stylesheets when the extension applies them.
  for (const {code} of sections) {
    if (!code.includes('@')) continue;
    const {TokenStream, Tokens} = (parserlib || loadParserlib()).css;
    const stream = new TokenStream(code);
    let depth = 0;
    for (let tok; (tok = stream.get()).id;) {
      if (tok.id === Tokens.LBRACE) depth++;
      else if (tok.id === Tokens.RBRACE && depth) depth--;
      else if (!depth && tok.atName === 'import')
        throw new Error('CSS imports are disabled in Less styles');
    }
  }
}
