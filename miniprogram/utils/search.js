// utils/search.js — 模型/场景搜索归一化（纯 CommonJS，不依赖 wx）
var SEARCH_SCENES = [
  { id: 'coding', name: '编程', keywords: ['编程', '写代码', '编程模型'], path: '/pages/board-coding/board-coding' },
  { id: 'writing', name: '写作', keywords: ['写作', '文案'], path: '/pages/scene-writing/scene-writing' },
  { id: 'vision', name: '视觉理解', keywords: ['视觉', '看图'], path: '/pages/scene-vision/scene-vision' },
  { id: 'longcontext', name: '长上下文', keywords: ['长上下文', '长文本'], path: '/pages/index/index?category=text&dim=multiturn' },
  { id: 'budget', name: '预算选型', keywords: ['预算', '多少钱'], path: '/pages/budget/budget' }
];

function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\s\-._()\/]+/g, ' ')
    .trim();
}

function normalizeCompact(s) {
  return normalize(s).replace(/\s+/g, '');
}

function tokens(s) {
  var n = normalize(s);
  if (!n) return [];
  var out = [];
  var re = /[a-z]+|[0-9]+|[一-龥]+/g;
  var m;
  while ((m = re.exec(n))) out.push(m[0]);
  return out;
}

// 查询 token 全部命中；数字 token 精确匹配（“4”命中 4.6 的 4，不命中 5.6）
function matchTokens(queryTokens, text) {
  if (!queryTokens.length) return false;
  var textTokens = tokens(text);
  if (!textTokens.length) return false;
  var set = {};
  for (var i = 0; i < textTokens.length; i++) set[textTokens[i]] = true;
  for (var j = 0; j < queryTokens.length; j++) {
    if (!set[queryTokens[j]]) return false;
  }
  return true;
}

function matchModel(query, fields) {
  var q = tokens(query);
  if (!q.length) return false;
  var text = (fields || []).join(' ');
  return matchTokens(q, text);
}

function matchScenes(query) {
  var q = normalizeCompact(query);
  if (!q) return [];
  var out = [];
  for (var i = 0; i < SEARCH_SCENES.length; i++) {
    var sc = SEARCH_SCENES[i];
    for (var j = 0; j < sc.keywords.length; j++) {
      var k = normalizeCompact(sc.keywords[j]);
      if (!k) continue;
      if (q.indexOf(k) >= 0 || k.indexOf(q) >= 0) {
        out.push({ id: sc.id, name: sc.name, path: sc.path });
        break;
      }
    }
  }
  return out;
}

module.exports = {
  SEARCH_SCENES: SEARCH_SCENES,
  normalize: normalize,
  normalizeCompact: normalizeCompact,
  tokens: tokens,
  matchModel: matchModel,
  matchScenes: matchScenes
};
