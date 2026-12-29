import { createHash, randomUUID } from 'node:crypto';
import { constants, openSync, closeSync, fstatSync, readFileSync, realpathSync,
  renameSync, unlinkSync, writeFileSync, fsyncSync, fchmodSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

export function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function read(path, limit = 512 * 1024) {
  if (realpathSync(path) !== path) fail('文件路径已改变，请重新绑定。', 409);
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) {
      fail('请选择大小合规、无硬链接的普通文件。');
    }
    const bytes = readFileSync(fd);
    if (bytes.length > limit) fail('文件过大。');
    return { bytes, mode: stat.mode & 0o777, revision: digest(bytes) };
  } finally {
    closeSync(fd);
  }
}

export function atomicWrite(path, bytes, { mode = 0o600, check } = {}) {
  const directory = dirname(path);
  const temporary = join(directory, '.review-flow-' + randomUUID());
  let exists = false;
  try {
    const fd = openSync(temporary, 'wx', mode);
    exists = true;
    try {
      writeFileSync(fd, bytes);
      fchmodSync(fd, mode);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    check?.();
    renameSync(temporary, path);
    exists = false;
    const parent = openSync(directory, 'r');
    try {
      fsyncSync(parent);
    } finally {
      closeSync(parent);
    }
  } finally {
    if (exists) unlinkSync(temporary);
  }
}

export function textOf(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    fail('配置文件必须使用 UTF-8。');
  }
}
