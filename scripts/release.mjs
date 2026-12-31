#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { changedMaterials, downloads, inventory, newer, requiredDocs, root, versionParts } from './repo.mjs';

const help = `用法：node scripts/release.mjs <patch | minor | 新版本号> [--dry-run]
例如：当前是 1.2.3，patch 升到 1.2.4，minor 升到 1.3.0，也可以直接写 2.0.0。
加 --dry-run 只预览。工具只改文件，提交、打标签和推送都由你执行。`;

function nextVersion(current, request) {
  const parts = versionParts(current);
  if (!parts) throw new Error('package.json 里的版本号应写成 1.2.3 这样的三段数字。');
  const [major, minor, patch] = parts;
  let next = request.replace(/^v/, '');
  if (request === 'patch') next = `${major}.${minor}.${patch + 1}`;
  if (request === 'minor') next = `${major}.${minor + 1}.0`;
  if (!versionParts(next)) throw new Error(`新版本号格式不对。\n${help}`);
  if (!newer(next, current)) throw new Error(`新版本号必须高于当前的 ${current}。`);
  return next;
}

// 先读完并核对所有文件。原样保留缩进、换行和与下载无关的版本号。
function plan(request) {
  const { files, markdownFiles, docPages } = inventory();
  for (const name of ['package.json', ...requiredDocs]) {
    if (!files.has(name)) throw new Error(`找不到普通文件：${name}`);
  }
  const raw = readFileSync(root + 'package.json', 'utf8');
  const parse = text => JSON.parse(text.replace(/^\uFEFF/, ''));
  const current = parse(raw)?.version;
  const next = nextVersion(current, request);
  const updated = raw.replace(/("version"\s*:\s*)"[^"]*"/, (_, prefix) => `${prefix}"${next}"`);
  if (parse(updated).version !== next) throw new Error('无法确认 package.json 的版本号位置，请检查文件。');
  const changes = [{ name: 'package.json', before: raw, after: updated }];
  for (const name of new Set([...requiredDocs, ...markdownFiles, ...docPages])) {
    const before = readFileSync(root + name, 'utf8');
    const links = downloads(before);
    if (!links.length && requiredDocs.includes(name)) throw new Error(`${name} 里找不到 BotSchool 下载地址。`);
    let after = before;
    // 从后往前替换，这样前面地址的位置不会变。
    for (const { offset, ref } of links.reverse()) {
      after = after.slice(0, offset) + `refs/tags/v${next}` + after.slice(offset + ref.length);
    }
    if (after !== before) changes.push({ name, before, after });
  }
  return { current, next, changes };
}

function write(name, before, after) {
  const path = root + name;
  const stat = lstatSync(path);
  if (!stat.isFile() || readFileSync(path, 'utf8') !== before) throw new Error('操作期间文件发生变化');
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, after, { flag: 'wx', mode: stat.mode });
    renameSync(temp, path);
  } catch (error) {
    if (error.code !== 'EEXIST') rmSync(temp, { force: true });
    throw error;
  }
}

function apply(changes) {
  const done = [];
  try {
    for (const change of changes) {
      write(change.name, change.before, change.after);
      done.push(change);
    }
  } catch (error) {
    const failed = changes[done.length].name;
    const pending = [];
    // 恢复时也核对内容，别把别人刚写的改动覆盖掉。
    for (const { name, before, after } of done.reverse()) {
      try { write(name, after, before); } catch { pending.push(name); }
    }
    const note = pending.length ? `这些文件没能恢复，请核对：${pending.join('、')}` : '本次已写入的改动已撤回。';
    throw new Error(`无法更新 ${failed}：${error.message}。${note}`);
  }
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return console.log(help);
  if (positionals.length !== 1) throw new Error(help);
  const { current, next, changes } = plan(positionals[0]);
  const dry = values['dry-run'];
  console.log(`${dry ? '预览' : '更新'}：${current} → ${next}`);
  if (!dry) apply(changes);
  for (const change of changes) {
    console.log(`${dry ? '将修改' : '已修改'}：${change.name}`);
  }
  const materials = changedMaterials('HEAD');
  if (!materials) console.log('未能读取 Git 记录，请自行核对还有哪些教材没提交。');
  else if (materials.length) console.log(`以下教材还没提交，请核对后用 git add 加入本次提交：\n  ${materials.join('\n  ')}`);
  if (dry) return console.log('预览结束，未改动文件。');
  // 不把文件名中的特殊字符当作命令。普通路径直接列出，含空格的路径用引号包住。
  const paths = changes.map(({ name }) => {
    const path = name.startsWith('-') ? `./${name}` : name;
    return /^[\p{L}\p{M}\p{N}_./-]+$/u.test(path) ? path : `'${path.replaceAll("'", "'\"'\"'")}'`;
  });
  console.log(`请先运行 node scripts/check.mjs。通过后，在仓库根目录核对并执行：
git add ${paths.join(' ')}
git diff --cached
git commit -m "发布 v${next}"
git tag v${next}
git push --atomic origin HEAD refs/tags/v${next}`);
}

try { main(); } catch (error) {
  if (error.code?.startsWith('ERR_PARSE_ARGS')) console.error(help);
  else if (error instanceof SyntaxError) console.error('BotSchool：无法读取 package.json，请检查 JSON 格式。');
  else console.error(`BotSchool：${error.message}`);
  process.exitCode = 1;
}
