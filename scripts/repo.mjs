// 检查和改版本号用同一份文件清单和下载地址规则，代码块里的安装命令也要算。
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { materialSources } from './install.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const requiredDocs = ['README.md', 'README.en.md', 'ENROLL.md', 'platforms/orca.md', 'docs/en.html'];

// 下载包即使解压在别的仓库内，也不能拿外层仓库的标签和改动来比。
export const hasGit = existsSync(root + '.git');
export function git(...args) {
  return spawnSync('git', ['--no-optional-locks', ...args], { cwd: root, encoding: 'utf8', windowsHide: true });
}

// 检查时和上次发布比，发布提示和当前提交比。两者都包含暂存、未暂存和新教材。
export function changedMaterials(ref) {
  if (!hasGit) return null;
  const diff = git('diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', '--no-textconv',
    ref, '--', ...materialSources);
  const added = git('ls-files', '--others', '-z', '--', ...materialSources);
  if (diff.status !== 0 || added.status !== 0) return null;
  return [...new Set((diff.stdout + added.stdout).split('\0').filter(Boolean))];
}

// 按实际目录项比对大小写，不沿符号链接或目录联接读写仓库外的文件。
export function inventory() {
  const files = new Set();
  const dirs = new Set();
  function walk(dir) {
    dirs.add(dir);
    for (const entry of readdirSync(root + dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const file = posix.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      if (entry.isFile()) files.add(file);
    }
  }
  walk('.');
  const markdownFiles = [...files].filter(file => /\.(?:md|markdown|mdown)$/i.test(file));
  const docPages = [...files].filter(file => file.startsWith('docs/') && /\.html?$/i.test(file));
  return { files, dirs, markdownFiles, docPages };
}

export function downloads(text) {
  const archive = /https:\/\/github\.com\/shiyimingcqu\/botschool\/archive\/([\w.+/-]+?)\.(?:tar\.gz|zip)\b/dg;
  return Array.from(text.matchAll(archive), match => ({
    ref: match[1], offset: match.indices[1][0],
    line: text.slice(0, match.index).split(/\r\n?|\n/).length,
  }));
}

export function versionParts(version) {
  if (typeof version !== 'string' || !/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(version)) return null;
  const parts = version.split('.').map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

export function newer(a, b) {
  const left = versionParts(a);
  const right = versionParts(b);
  const i = left.findIndex((n, i) => n !== right[i]);
  return i !== -1 && left[i] > right[i];
}
