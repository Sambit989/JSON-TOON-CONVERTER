// server.js
const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const cors = require('cors');
const multer = require('multer');

const { jsonToToon, toonToJson } = require('./converter');

const app = express();
const upload = multer();

app.use(cors());
app.use(bodyParser.json({ limit: '5mb' }));
app.use(bodyParser.text({ limit: '5mb', type: ['text/*', 'application/*'] }));
app.use(express.static(path.join(__dirname, 'public')));

// API: JSON -> TOON
app.post('/api/json-to-toon', upload.none(), (req, res) => {
  try {
    // Accept either JSON body or raw text in 'json' field
    let data = req.body;
    if (typeof data === 'object' && Object.keys(data).length === 0 && req.body === '') {
      // try raw text body from text/plain
      data = req.body;
    }
    // bodyParser.json will have parsed object; if text, treat as string
    const input = (typeof req.body === 'string' && req.body.trim()) ? req.body : req.body;
    // Work both if JSON string or object
    const toon = jsonToToon(input, { flatten: true });
    res.json({ success: true, toon });
  } catch (err) {
    res.status(400).json({ success: false, error: String(err.message || err) });
  }
});

// API: TOON -> JSON
app.post('/api/toon-to-json', upload.none(), (req, res) => {
  try {
    const text = typeof req.body === 'string' ? req.body : req.body.toon || req.body.text;
    if (!text || !text.trim()) {
      // maybe JSON parsed into object? not valid.
      return res.status(400).json({ success: false, error: 'Empty TOON input' });
    }
    const obj = toonToJson(text);
    res.json({ success: true, json: obj });
  } catch (err) {
    res.status(400).json({ success: false, error: String(err.message || err) });
  }
});

// Fallback: serve index
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`JSON ⇄ TOON converter running at http://localhost:${PORT}`);
});
