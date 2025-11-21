// app.js - frontend that calls backend or uses client-side converter
// Client-side converter is a stripped, in-browser copy of converter.js functions

// ---------- minimal client-side converter (same logic used server-side) ----------
function isObject(val) { return typeof val === 'object' && val !== null && !Array.isArray(val); }
function flattenObject(obj, prefix = '') {
  const out = {};
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    const key = prefix ? `${prefix}.${k}` : k;
    if (isObject(v)) Object.assign(out, flattenObject(v, key));
    else out[key] = v;
  }
  return out;
}
function collectFields(arr) {
  const set = new Set();
  for (const item of arr) {
    const flat = isObject(item) ? flattenObject(item) : { value: item };
    for (const k of Object.keys(flat)) set.add(k);
  }
  return Array.from(set);
}
function jsonToToonClient(input) {
  let parsed;
  if (typeof input === 'string') parsed = JSON.parse(input);
  else parsed = input;
  if (Array.isArray(parsed)) {
    return blockJsonToToonClient('root', parsed);
  }
  if (isObject(parsed)) {
    let out = '';
    for (const k of Object.keys(parsed)) {
      out += blockJsonToToonClient(k, parsed[k]) + '\n\n';
    }
    return out.trim();
  }
  return `value:\n  ${parsed}`;
}
function blockJsonToToonClient(key, value) {
  if (Array.isArray(value)) {
    if (value.length === 0) return `${key}[0]{}:\n`;
    const isArrayOfObjects = value.every(v => isObject(v));
    if (!isArrayOfObjects) {
      const fields = ['value'];
      const header = `${key}[${value.length}]{${fields.join(',')}}:\n`;
      const rows = value.map(v => `  ${v}`).join('\n');
      return header + rows;
    }
    const fields = collectFields(value);
    const header = `${key}[${value.length}]{${fields.join(',')}}:\n`;
    const rows = value.map(item => {
      const flat = flattenObject(item);
      const rowVals = fields.map(f => (flat[f] === undefined ? '' : flat[f]));
      return '  ' + rowVals.join(',');
    }).join('\n');
    return header + rows;
  } else if (isObject(value)) {
    const flat = flattenObject(value);
    const fields = Object.keys(flat);
    const header = `${key}{${fields.join(',')}}:\n`;
    const row = '  ' + fields.map(f => flat[f]).join(',');
    return header + row;
  } else {
    return `${key}:{value}:\n  ${value}`;
  }
}

// simple TOON->JSON client-side (same rules as server)
function setNested(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (i === parts.length - 1) cur[p] = value;
    else {
      if (!cur[p] || !isObject(cur[p])) cur[p] = {};
      cur = cur[p];
    }
  }
}
function parsePrimitive(v) {
  if (v === '') return '';
  if (/^-?\d+(\.\d+)?$/.test(v)) return v.includes('.') ? parseFloat(v) : parseInt(v, 10);
  if (v.toLowerCase() === 'true') return true;
  if (v.toLowerCase() === 'false') return false;
  return v;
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
    if (!m) { i++; continue; }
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
function toonToJsonClient(text) {
  const blocks = parseToonBlocks(text);
  const out = {};
  for (const b of blocks) {
    const { key, fields, rows } = b;
    if (!fields || fields.length === 0) {
      out[key] = rows.join('\n');
      continue;
    }
    const arr = rows.map(rline => {
      const vals = rline.split(',').map(s => s.trim());
      const obj = {};
      for (let fi = 0; fi < fields.length; fi++) {
        const field = fields[fi];
        const val = vals[fi] === undefined ? '' : vals[fi];
        setNested(obj, field, parsePrimitive(val));
      }
      return obj;
    });
    if (b.count === 1 || arr.length === 1) out[key] = arr[0];
    else out[key] = arr;
  }
  return out;
}

// ---------- UI wiring ----------
const inputArea = document.getElementById('inputArea');
const outputArea = document.getElementById('outputArea');
const convertBtn = document.getElementById('convertBtn');
const modeSelect = document.getElementById('mode');
const convertMode = document.getElementById('convertMode');
const downloadBtn = document.getElementById('downloadBtn');
const fileInput = document.getElementById('fileInput');
const loadFileBtn = document.getElementById('loadFile');
const clearInputBtn = document.getElementById('clearInput');
const loadExampleBtn = document.getElementById('loadExample');

loadExampleBtn.addEventListener('click', () => {
  const ex = document.getElementById('exampleJson').innerText.trim();
  inputArea.value = ex;
});

clearInputBtn.addEventListener('click', () => {
  inputArea.value = '';
  outputArea.value = '';
});

loadFileBtn.addEventListener('click', () => {
  const file = fileInput.files[0];
  if (!file) return alert('Choose a file first');
  const reader = new FileReader();
  reader.onload = e => inputArea.value = e.target.result;
  reader.readAsText(file);
});

convertBtn.addEventListener('click', async () => {
  const mode = modeSelect.value;
  const useApi = convertMode.value === 'api';
  const text = inputArea.value.trim();
  if (!text) return alert('Paste or load input first');

  if (useApi) {
    try {
      if (mode === 'json-to-toon') {
        // POST JSON - the API expects raw JSON body or JSON content
        const parsed = JSON.parse(text); // validate first
        const resp = await fetch('/api/json-to-toon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed)
        });
        const data = await resp.json();
        if (!data.success) throw new Error(data.error || 'Server error');
        outputArea.value = data.toon;
      } else {
        const resp = await fetch('/api/toon-to-json', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: text
        });
        const data = await resp.json();
        if (!data.success) throw new Error(data.error || 'Server error');
        outputArea.value = JSON.stringify(data.json, null, 2);
      }
    } catch (err) {
      alert('API error: ' + err.message);
    }
  } else {
    // client-side conversion
    try {
      if (mode === 'json-to-toon') {
        const toon = jsonToToonClient(text);
        outputArea.value = toon;
      } else {
        const obj = toonToJsonClient(text);
        outputArea.value = JSON.stringify(obj, null, 2);
      }
    } catch (err) {
      alert('Client conversion error: ' + err.message);
    }
  }
});

downloadBtn.addEventListener('click', () => {
  const text = outputArea.value;
  if (!text) return alert('No output to download');
  const blob = new Blob([text], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  // filename based on mode
  const mode = modeSelect.value;
  a.download = mode === 'json-to-toon' ? 'output.toon.txt' : 'output.json';
  a.click();
  URL.revokeObjectURL(url);
});
