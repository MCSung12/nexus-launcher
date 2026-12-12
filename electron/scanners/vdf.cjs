'use strict';
// Parseur minimal du format Valve KeyValues (libraryfolders.vdf, appmanifest_*.acf).

function parseVdf(text) {
  let i = 0;
  const n = text.length;
  const root = {};
  const stack = [root];
  let pendingKey = null;

  function readString() {
    // on est sur le guillemet ouvrant
    i++;
    let out = '';
    while (i < n) {
      const c = text[i];
      if (c === '\\' && i + 1 < n) {
        const nx = text[i + 1];
        out += nx === 'n' ? '\n' : nx === 't' ? '\t' : nx;
        i += 2;
        continue;
      }
      if (c === '"') { i++; break; }
      out += c;
      i++;
    }
    return out;
  }

  function readBare() {
    let out = '';
    while (i < n && !/[\s{}"]/.test(text[i])) out += text[i++];
    return out;
  }

  while (i < n) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '{') {
      const obj = {};
      const parent = stack[stack.length - 1];
      if (pendingKey !== null) parent[pendingKey] = obj;
      pendingKey = null;
      stack.push(obj);
      i++;
      continue;
    }
    if (c === '}') {
      if (stack.length > 1) stack.pop();
      pendingKey = null;
      i++;
      continue;
    }
    const token = c === '"' ? readString() : readBare();
    if (c !== '"' && token === '') { i++; continue; }
    if (pendingKey === null) {
      pendingKey = token;
    } else {
      stack[stack.length - 1][pendingKey] = token;
      pendingKey = null;
    }
  }
  return root;
}

// Accès insensible à la casse (les clés Valve varient : "AppState" / "appstate").
function getCI(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (key in obj) return obj[key];
  const lk = key.toLowerCase();
  for (const k of Object.keys(obj)) if (k.toLowerCase() === lk) return obj[k];
  return undefined;
}

module.exports = { parseVdf, getCI };
