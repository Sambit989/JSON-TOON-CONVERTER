// converter.js
// Exports: jsonToToon(obj, options) and toonToJson(toonText)
// Default behavior: flatten nested objects using dot notation for fields.

function isObject(val) {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

// Flatten object keys with dot notation (depth-first)
function flattenObject(obj, prefix = '') {
  const out = {};
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    const key = prefix ? `${prefix}.${k}` : k;
    if (isObject(v)) {
      Object.assign(out, flattenObject(v, key));
    } else {
      out[key] = v;
    }
  }
  return out;
}

// Given array of objects, collect unified field list (order deterministic)
function collectFields(arr) {
  const set = new Set();
  for (const item of arr) {
    const flat = isObject(item) ? flattenObject(item) : { value: item };
    for (const k of Object.keys(flat)) set.add(k);
  }
  return Array.from(set);
}

// Convert a single array or object block into TOON
function blockJsonToToon(key, value, opts = {}) {
  // opts.flatten: boolean (default true)
  const flatten = opts.flatten !== false;

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return `${key}[0]{}:\n`;
    }
    // If array of primitives, create a single-field table 'value'
    const isArrayOfObjects = value.every(v => isObject(v));
    if (!isArrayOfObjects) {
      // primitives (or mixed) - use "value" as field
      const fields = ['value'];
      const header = `${key}[${value.length}]{${fields.join(',')}}:\n`;
      const rows = value.map(v => `  ${v}`).join('\n');
      return header + rows;
    }

    const fields = collectFields(value);
    const header = `${key}[${value.length}]{${fields.join(',')}}:\n`;
    // build rows: for each item, flatten and map fields (missing -> null)
    const rows = value.map(item => {
      const flat = flatten ? flattenObject(item) : item;
      const rowVals = fields.map(f => (flat[f] === undefined ? '' : flat[f]));
      return '  ' + rowVals.join(',');
    }).join('\n');
    return header + rows;
  } else if (isObject(value)) {
    const flat = flatten ? flattenObject(value) : value;
    const fields = Object.keys(flat);
    const header = `${key}{${fields.join(',')}}:\n`;
    const row = '  ' + fields.map(f => flat[f]).join(',');
    return header + row;
  } else {
    // primitive
    return `${key}:{value}:\n  ${value}`;
  }
}

// Top-level JSON -> TOON converter
function jsonToToon(obj, opts = {}) {
  // obj can be a string (JSON) or already-parsed object
  let parsed = obj;
  if (typeof obj === 'string') {
    try {
      parsed = JSON.parse(obj);
    } catch (e) {
      throw new Error('Invalid JSON');
    }
  }
  // If top-level is array, treat as anonymous array block 'root'
  let result = '';
  if (Array.isArray(parsed)) {
    result += blockJsonToToon('root', parsed, opts) + '\n';
    return result.trim();
  }

  if (isObject(parsed)) {
    for (const topKey of Object.keys(parsed)) {
      result += blockJsonToToon(topKey, parsed[topKey], opts) + '\n\n';
    }
    return result.trim();
  }

  // primitive
  return `value:\n  ${parsed}`;
}

/* ---------------------------
   TOON -> JSON parser
   Supports multiple blocks separated by blank lines.
   Header pattern:
     key[<count>]{f1,f2,...}:
     or key{f1,f2,...}:
   Rows: subsequent indented or not lines until blank line or next header.
   Assumes simple CSV (no quoted commas).
---------------------------- */

function setNested(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (i === parts.length - 1) {
      cur[p] = value;
    } else {
      if (!cur[p] || !isObject(cur[p])) cur[p] = {};
      cur = cur[p];
    }
  }
}

function parseToonBlocks(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let i = 0;
  const headerRegex = /^\s*([A-Za-z0-9_.-]+)(?:\[(\d+)\])?\{([^}]*)\}:\s*$/;
  while (i < lines.length) {
    let line = lines[i];
    if (!line.trim()) { i++; continue; }
    const m = line.match(headerRegex);
    if (!m) {
      // Unexpected line: skip until next header
      i++; continue;
    }
    const key = m[1];
    const count = m[2] ? parseInt(m[2], 10) : null;
    const fields = m[3].split(',').map(s => s.trim()).filter(Boolean);
    i++;
    const rows = [];
    while (i < lines.length && lines[i].trim()) {
      rows.push(lines[i].trim());
      i++;
    }
    blocks.push({ key, count, fields, rows });
  }
  return blocks;
}

function toonToJson(text) {
  const blocks = parseToonBlocks(text);
  const out = {};
  for (const b of blocks) {
    const { key, fields, rows } = b;
    // If fields empty, skip
    if (!fields || fields.length === 0) {
      out[key] = rows.join('\n');
      continue;
    }
    // Build array of objects
    const arr = rows.map(rline => {
      // split by comma into values
      const vals = rline.split(',').map(s => s.trim());
      const obj = {};
      for (let fi = 0; fi < fields.length; fi++) {
        const field = fields[fi];
        const val = vals[fi] === undefined ? '' : vals[fi];
        // set nested path accordingly
        setNested(obj, field, parsePrimitive(val));
      }
      return obj;
    });
    // If header had count 1 or block had exactly one row and no explicit [n], convert to object
    if (b.count === 1 || arr.length === 1) {
      out[key] = arr[0];
    } else {
      out[key] = arr;
    }
  }
  return out;
}

// Try to convert strings that look like numbers or booleans, else keep as string
function parsePrimitive(v) {
  if (v === '') return '';
  if (/^-?\d+(\.\d+)?$/.test(v)) {
    return v.includes('.') ? parseFloat(v) : parseInt(v, 10);
  }
  if (v.toLowerCase() === 'true') return true;
  if (v.toLowerCase() === 'false') return false;
  return v;
}

module.exports = {
  jsonToToon,
  toonToJson
};
