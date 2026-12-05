import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const VERSION = 'v53';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

// ==================== 数据缓存 ====================
// 模块级缓存，避免每次请求都读取大文件
let cachedCards = null;

function loadData() {
  if (cachedCards) return cachedCards;
  const dataPath = path.join(HERE, 'data.json');
  const raw = fs.readFileSync(dataPath, 'utf8');
  const data = JSON.parse(raw);
  cachedCards = data.cards || [];
  return cachedCards;
}

// ==================== 语言处理 ====================
// 指定 lang 时把多语言对象 {"zh-Hans": "...", "en-EN": "..."} 转为对应语言的字符串
function pickLang(value, lang) {
  if (!value) return value;
  if (typeof value !== 'object' || Array.isArray(value)) return value;
  if (lang) return value[lang] || value['en-EN'] || value['zh-Hans'] || '';
  return value;
}

// ==================== 卡牌扁平化 ====================
function buildCard(raw, lang, fieldsSet) {
  const j = raw.json || {};
  const out = {};

  // 顶层元数据
  out.id = raw.id;
  out.cardId = raw.cardId;
  out.importId = raw.importId;
  out.reserved = raw.reserved === true;

  // 展开 json 内字段（跳过与元数据重复的 id / import_id）
  for (const [k, v] of Object.entries(j)) {
    if (k === 'id' || k === 'import_id') continue;
    out[k] = (k === 'title' || k === 'text') ? pickLang(v, lang) : v;
  }

  // 字段过滤
  if (fieldsSet && fieldsSet.size > 0) {
    const filtered = {};
    for (const f of fieldsSet) {
      if (Object.prototype.hasOwnProperty.call(out, f)) filtered[f] = out[f];
    }
    return filtered;
  }
  return out;
}

// ==================== 参数解析 ====================
function parseFields(input) {
  if (input === null || input === undefined || input === '') return null;
  let arr;
  if (Array.isArray(input)) arr = input;
  else if (typeof input === 'string') arr = input.split(',');
  else return null;
  const cleaned = arr.map(s => String(s).trim()).filter(Boolean);
  return cleaned.length ? new Set(cleaned) : null;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
  });
}

// ==================== 函数入口 ====================
export default async function handler(req, context) {
  if (req.method === 'OPTIONS') {
    return new Response('', { status: 200, headers: CORS_HEADERS });
  }

  let lang = null;
  let fieldsInput = null;

  if (req.method === 'GET') {
    const url = new URL(req.url);
    lang = url.searchParams.get('lang');
    fieldsInput = url.searchParams.get('fields');
  } else if (req.method === 'POST') {
    try {
      const body = await req.json();
      lang = body.lang || null;
      fieldsInput = body.fields;
    } catch {
      return jsonResponse({ error: 'Invalid JSON' }, 400);
    }
  } else {
    return jsonResponse({ error: 'Method Not Allowed' }, 405);
  }

  try {
    const cards = loadData();
    const fieldsSet = parseFields(fieldsInput);
    const processed = cards.map(c => buildCard(c, lang, fieldsSet));

    return jsonResponse({
      version: VERSION,
      cards: processed
    });
  } catch (err) {
    console.error('加载数据失败:', err);
    return jsonResponse({ error: err.message }, 500);
  }
}