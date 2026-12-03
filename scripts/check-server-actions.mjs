// Server Action の権限チェック漏れを探す（読むだけ。DB には触らない）
//
//   node scripts/check-server-actions.mjs
//
// 'use server' のファイルの export のうち、画面（'use server'・server-only 以外のファイル）から
// import されているもの＝ブラウザから直接呼べるものについて、関数の先頭で
// requireLogin() / requirePermission() を呼んでいるかを確かめる。漏れがあれば一覧を出して終了コード 1。
//
// ほかの Server Action の中からだけ呼ばれる export は外から呼べないので対象外（一覧の末尾に件数だけ出す）。
// ログイン前に使うもの・チェックが要らないものは ALLOW に理由つきで足す。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'app');

/** チェックを入れない関数（ファイル#関数名: 理由） */
const ALLOW = {
  'app/_lib/funcs.ts#serverErrorLog': 'ログイン画面のエラーをサーバーのログに出すだけ',
  'app/login/_lib/funcs.ts#login': 'ログインそのもの（担当者マスタの登録もここで確かめる）',
  'app/signup/_lib/funcs.ts#signup': '招待メールからの初回設定。本人のセッションだけを見る',
  'app/(main)/_lib/funcs.ts#logout': 'セッションが切れていてもログアウトできるようにする',
};

const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
  }
})(APP);

const src = Object.fromEntries(files.map((f) => [f, fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')]));
const rel = (f) => path.relative(REPO, f).split(path.sep).join('/');
const isServerAction = (f) => /^\s*['"]use server['"]/.test(src[f]);
const isServerOnly = (f) => /^import ['"]server-only['"]/m.test(src[f]);

function resolve(from, spec) {
  let base;
  if (spec.startsWith('@/')) base = path.join(REPO, spec.slice(2));
  else if (spec.startsWith('.')) base = path.join(path.dirname(from), spec);
  else return null;
  for (const c of [base + '.ts', base + '.tsx', path.join(base, 'index.ts')]) {
    if (src[path.normalize(c)] !== undefined) return path.normalize(c);
  }
  return null;
}

// 画面側から import されている Server Action（ファイル#関数名 → import しているファイル）
const exposed = new Map();
for (const f of files) {
  if (isServerAction(f) || isServerOnly(f)) continue;
  const re = /import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(src[f]))) {
    const target = resolve(f, m[2]);
    if (!target || !isServerAction(target)) continue;
    for (let name of m[1].split(',')) {
      name = name
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)[0];
      if (!name) continue;
      const key = `${rel(target)}#${name}`;
      if (!exposed.has(key)) exposed.set(key, []);
      exposed.get(key).push(rel(f));
    }
  }
}

const missing = [];
let internal = 0;
let checked = 0;
for (const f of files.filter(isServerAction)) {
  const s = src[f];
  const re = /^export const (\w+) = async \(/gm;
  let m;
  while ((m = re.exec(s))) {
    const key = `${rel(f)}#${m[1]}`;
    if (!exposed.has(key)) {
      internal++;
      continue;
    }
    if (ALLOW[key]) continue;
    // 本体の最初の文（"=> {" の次の行）で呼んでいるか
    const rest = s.slice(m.index);
    const open = rest.search(/=>\s*\{\n/);
    const firstLine = open < 0 ? '' : rest.slice(open).split('\n')[1] || '';
    if (/\b(requireLogin|requirePermission)\(/.test(firstLine)) checked++;
    else missing.push(`${key}  ← ${exposed.get(key)[0]}`);
  }
}

console.log(`画面から呼べる Server Action: チェックあり ${checked} / 除外 ${Object.keys(ALLOW).length}`);
console.log(`ほかの Server Action からだけ呼ばれる export（外から呼べない）: ${internal}`);
if (missing.length) {
  console.log(`\n権限チェックが無い（関数の先頭で requireLogin / requirePermission を呼ぶ）: ${missing.length}`);
  for (const x of missing) console.log('  ' + x);
  process.exit(1);
}
console.log('漏れなし');
