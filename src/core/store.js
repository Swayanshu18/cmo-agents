import fs from 'node:fs';
import path from 'node:path';

/** One JSON file, written atomically. All changes go through `update`. */
export class Store {
  constructor(file, initial) {
    this.file = file;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.data = fs.existsSync(file) ? { ...initial, ...JSON.parse(fs.readFileSync(file, 'utf8')) } : structuredClone(initial);
  }
  update(fn) {
    const next = structuredClone(this.data);
    const result = fn(next);
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    fs.renameSync(tmp, this.file);
    this.data = next;
    return result;
  }
}
