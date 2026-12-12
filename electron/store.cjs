'use strict';
const fs = require('fs');
const path = require('path');

// Petit stockage JSON atomique (.tmp + .bak + rename).
class JsonStore {
  constructor(file, defaults) {
    this.file = file;
    this.defaults = defaults;
    this.data = this._load();
    this._timer = null;
  }

  _load() {
    for (const f of [this.file, this.file + '.bak']) {
      try {
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        return { ...structuredClone(this.defaults), ...d };
      } catch { /* suivant */ }
    }
    return structuredClone(this.defaults);
  }

  saveNow() {
    clearTimeout(this._timer);
    this._timer = null;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    if (fs.existsSync(this.file)) {
      try { fs.copyFileSync(this.file, this.file + '.bak'); } catch { /* ignore */ }
    }
    fs.renameSync(tmp, this.file);
  }

  save() {
    if (this._timer) return;
    this._timer = setTimeout(() => this.saveNow(), 400);
  }
}

module.exports = { JsonStore };
