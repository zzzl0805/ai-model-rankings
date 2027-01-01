// 模型元数据辅助 - 友好名、厂商、点评、优缺点
// 供各页面统一调用

// 模型名 → 友好显示名
var NAME_MAP = {
  'MiniMax-M3': 'MiniMax M3', 'MiniMax-M2.7': 'MiniMax M2.7', 'MiniMax-M2.5': 'MiniMax M2.5',
  'MiniMax-M2.1': 'MiniMax M2.1', 'MiniMax-M2': 'MiniMax M2', 'MiniMax-M1': 'MiniMax M1',
  'Hy4 preview': '混元4 Preview', 'Hy4': '混元4',
  'Hy3 preview': '混元3 Preview', 'Hy3': '混元3',
  'HunyuanImage 3.0 Instruct': '混元图像 3.0 Instruct', 'HunyuanImage 3.0': '混元图像 3.0',
  'HunyuanVideo 1.5': '混元视频 1.5',
  'claude-fable-5': 'Claude Fable 5', 'claude-opus-4-8': 'Claude Opus 4.8',
  'claude-opus-4-7': 'Claude Opus 4.7', 'claude-opus-4-6': 'Claude Opus 4.6',
  'claude-sonnet-5': 'Claude Sonnet 5', 'claude-haiku-4': 'Claude Haiku 4.5',
  'gpt-5.6-sol-xhigh': 'GPT-5.6 Sol', 'gpt-5.6': 'GPT-5.6', 'gpt-5.5': 'GPT-5.5',
  'gpt-5.4': 'GPT-5.4', 'gpt-5.2': 'GPT-5.2', 'gpt-5-mini': 'GPT-5 Mini', 'gpt-5': 'GPT-5',
  'gemini-3.6-flash': 'Gemini 3.6 Flash', 'gemini-3.5-flash': 'Gemini 3.5 Flash',
  'gemini-3-flash': 'Gemini 3 Flash', 'gemini-3.1-pro-preview': 'Gemini 3.1 Pro',
  'gemini-3-pro': 'Gemini 3 Pro', 'gemini-2.5-pro': 'Gemini 2.5 Pro',
  'deepseek-v4': 'DeepSeek-V4', 'deepseek-v3': 'DeepSeek-V3', 'deepseek-r1': 'DeepSeek-R1',
  'glm-5.2': 'GLM-5.2', 'glm-5.1': 'GLM-5.1', 'glm-5': 'GLM-5', 'glm-4.7': 'GLM-4.7',
  'kimi-k3': 'Kimi K3', 'kimi-k2.7': 'Kimi K2.7', 'kimi-k2.6': 'Kimi K2.6',
  'qwen3-max': 'Qwen3 Max', 'qwen-plus': 'Qwen Plus', 'qwen-flash': 'Qwen Flash',
  'grok-4': 'Grok-4', 'grok-3': 'Grok-3', 'muse-spark': 'Muse Spark',
  'llama-4-maverick': 'Llama 4 Maverick', 'llama-4-scout': 'Llama 4 Scout',
  'ernie-5': '文心 ERNIE 5', 'hunyuan': '混元', 'mimo-v2': 'MiMo v2', 'minimax': 'MiniMax',
};

// 所有可见文案统一去 GPT：ChatGPT/GPT-6/OpenAI GPT-6 → OpenAI / OpenAI-6；不改 id/URL/API 字段
function normalizeGPTDisplay(name) {
  var s = String(name == null ? '' : name);
  s = s.replace(/OpenAI\s*GPT-/gi, 'OpenAI-');
  s = s.replace(/OpenAI\s+GPT\b/gi, 'OpenAI');
  s = s.replace(/ChatGPT/gi, 'OpenAI');
  s = s.replace(/GPT/gi, 'OpenAI');
  s = s.replace(/OpenAI\s+OpenAI/gi, 'OpenAI');
  s = s.replace(/OpenAI-OpenAI/gi, 'OpenAI');
  return s;
}

// 递归清洗页面可见对象的字符串字段（跳过 id/url/路径等非展示字段）
var GPT_SKIP_KEYS = {
  url: 1, sourceUrl: 1, sources: 1, docsUrl: 1, id: 1, entityId: 1, refId: 1, key: 1, query: 1,
  relatedProductIds: 1, productIds: 1, modelIds: 1, familyId: 1, companyId: 1,
  providerId: 1, providerRaw: 1, profileId: 1, slug: 1, path: 1, href: 1,
  legacyAliases: 1, aliases: 1, rankingName: 1, apiModelIds: 1, fullName: 1,
  owner: 1, repo: 1, image: 1, icon: 1, avatar: 1
};
function sanitizeVisible(obj, depth) {
  depth = depth || 0;
  if (depth > 8) return obj;
  if (typeof obj === 'string') return normalizeGPTDisplay(obj);
  if (Array.isArray(obj)) return obj.map(function (x) { return sanitizeVisible(x, depth + 1); });
  if (obj && typeof obj === 'object') {
    var out = {};
    for (var k in obj) {
      if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
      out[k] = GPT_SKIP_KEYS[k] ? obj[k] : sanitizeVisible(obj[k], depth + 1);
    }
    return out;
  }
  return obj;
}

function getDisplayNameRaw(name) {
  if (!name) return '';
  // 精确匹配
  for (var key in NAME_MAP) {
    if (name === key || name.indexOf(key) === 0) {
      var rest = name.substring(key.length);
      // 处理变体后缀
      if (rest.indexOf('-thinking') === 0) return NAME_MAP[key] + ' (思考)';
      if (rest.indexOf('-high') === 0) return NAME_MAP[key] + ' (高配)';
      if (rest.indexOf('-preview') === 0) return NAME_MAP[key] + ' (预览)';
      if (rest === '') return NAME_MAP[key];
    }
  }
  // 清理残留 provider
  var cleaned = name.replace(/Anthropic|Google|OpenAI|Meta|Moonshot|Z\.ai|Xiaomi|MiniMax|Tencent|Baidu|Bytedance/g, '').trim();
  return (!cleaned || cleaned.charAt(0) === '-') ? name : cleaned;
}

function getDisplayName(name) {
  return normalizeGPTDisplay(getDisplayNameRaw(name));
}

function getProviderCN(name) {
  var n = (name || '').toLowerCase();
  if (/^hy[0-9]|^hunyuan|混元/.test(n)) return '腾讯';
  // 必须先匹配 kling（避免 kling-o1 被下面的 o\d 误判，且不能匹配 inkling）
  if (/^kling/.test(n)) return '快手';
  if (/seedance|dreamina|dola-seed|seed-\d/.test(n)) return '字节跳动';
  if (/wan|wanx/.test(n)) return '阿里万相';
  if (/happyhorse/.test(n)) return '阿里';
  if (/veo/.test(n)) return 'Google';
  if (/sora/.test(n)) return 'OpenAI';
  if (/claude|opus|sonnet|haiku|fable/.test(n)) return 'Anthropic';
  if (/gpt|chatgpt|^o[1-9]-|^o[1-9]$|o4-mini/.test(n)) return 'OpenAI';
  if (/gemini/.test(n)) return 'Google';
  if (/^yi[\s-]|^yi$/.test(n)) return '零一万物';
  if (/internlm|intern-?lm/.test(n)) return '上海AI实验室';
  if (/^spark-?4/.test(n)) return '讯飞星火';
  if (/deepseek/.test(n)) return '深度求索';
  if (/glm/.test(n)) return '智谱AI';
  if (/kimi/.test(n)) return '月之暗面';
  if (/qwen|qwq/.test(n)) return '阿里通义';
  if (/grok/.test(n)) return 'xAI';
  if (/muse|llama/.test(n)) return 'Meta';
  if (/ernie|wenxin/.test(n)) return '百度';
  if (/hunyuan/.test(n)) return '腾讯';
  if (/mimo/.test(n)) return '小米';
  if (/minimax|abab/.test(n)) return 'MiniMax';
  if (/mistral|magistral|mixtral/.test(n)) return 'Mistral';
  if (/doubao/.test(n)) return '字节豆包';
  if (/inkling/.test(n)) return 'Thinking Machines';
  if (/cogvideo|cogview/.test(n)) return '智谱AI';
  if (/stepfun|step-/.test(n)) return '阶跃星辰';
  if (/command-/.test(n)) return 'Cohere';
  if (/phi-/.test(n)) return '微软';
  if (/gemma/.test(n)) return 'Google';
  if (/nemotron/.test(n)) return 'NVIDIA';
  if (/reka/.test(n)) return 'Reka';
  if (/olmo/.test(n)) return 'AI2';
  if (/granite/.test(n)) return 'IBM';
  if (/nova/.test(n)) return 'Amazon';
  if (/mercury/.test(n)) return 'Inception';
  if (/amazon-nova/.test(n)) return 'Amazon';
  return '其他';
}

// 国产厂商白名单（按厂商注册地，取值见 docs/DATA_PIPELINE.md）
var CN_PROVIDERS = {
  '01ai': 1, '01.ai': 1, 'internlm': 1, 'iflytek': 1,
  'alibaba': 1, 'ant-group': 1, 'aorizon': 1, 'baidu': 1, 'bytedance': 1,
  'deepseek': 1, 'hidream': 1, 'kling': 1, 'meituan': 1, 'minimax': 1,
  'moonshot': 1, 'shengshu': 1, 'skyreel': 1, 'stepfun': 1, 'tencent': 1,
  'unisound': 1, 'xiaomi': 1, 'zai': 1
};

// 原始 provider → 展示名。用 m.provider 比用模型名猜更准
// （如 Microsoft-ai / bytedance 这类名字里看不出来的）
var RAW_PROVIDER_CN = {
  'alibaba': '阿里', 'ant-group': '蚂蚁', 'aorizon': '阿里', 'baidu': '百度', 'bytedance': '字节',
  'deepseek': 'DeepSeek', 'hidream': 'HiDream', 'kling': '快手', 'meituan': '美团', 'minimax': 'MiniMax',
  'moonshot': '月之暗面', 'shengshu': '生数', 'skyreel': '昆仑万维', 'stepfun': '阶跃星辰', 'tencent': '腾讯',
  'unisound': '云知声', 'xiaomi': '小米', 'zai': '智谱',
  'google': 'Google', 'openai': 'OpenAI', 'anthropic': 'Anthropic', 'meta': 'Meta', 'xai': 'xAI',
  'mistral': 'Mistral', 'nvidia': 'NVIDIA', 'amazon': 'Amazon', 'cohere': 'Cohere',
  'microsoft': 'Microsoft', 'microsoft-ai': 'Microsoft', 'bfl': 'Black Forest',
  'luma-ai': 'Luma', 'runway': 'Runway', 'pika': 'Pika', 'ideogram': 'Ideogram',
  'recraft': 'Recraft', 'upstage': 'Upstage', 'perplexity': 'Perplexity', 'ibm': 'IBM',
  'allenai': 'AllenAI', 'poolside': 'Poolside', 'reflection': 'Reflection', 'reve': 'Reve',
  'genmo': 'Genmo', 'diffbot': 'Diffbot', 'inception-ai': 'Inception', 'krea': 'Krea',
  'leonardo-ai': 'Leonardo', 'kandinsky': 'Kandinsky', 'thinking machines': 'Thinking Machines',
};

// 展示名（中文厂商）→ 是否国产。provider 为空时按模型名推断兜底
var CN_DISPLAY_NAMES = {
  '阿里': 1, '阿里通义': 1, '阿里万相': 1, '深度求索': 1, '月之暗面': 1, '智谱': 1, '智谱ai': 1,
  '百度': 1, '腾讯': 1, '小米': 1, 'minimax': 1, '字节豆包': 1, '字节跳动': 1, '快手': 1,
  '阶跃星辰': 1, '生数': 1, '昆仑万维': 1, '美团': 1, '蚂蚁': 1, '云知声': 1,
  '零一万物': 1, '上海ai实验室': 1, '讯飞星火': 1,
};

function getProviderDisplay(raw, name) {
  var k = String(raw || '').toLowerCase();
  if (RAW_PROVIDER_CN[k]) return RAW_PROVIDER_CN[k];
  var guessed = getProviderCN(name);
  return guessed === '其他' ? '未知厂商' : guessed;
}

function isDomestic(rawProvider, modelName) {
  var k = String(rawProvider || '').toLowerCase();
  if (k) return !!CN_PROVIDERS[k];
  // 数据里约 10% 条目 provider 为空（老模型居多），按名称推断兜底
  if (!modelName) return false;
  return !!CN_DISPLAY_NAMES[String(getProviderCN(modelName)).toLowerCase()];
}

// 数据可靠性：根据投票数/会话数
function getConfidence(votes) {
  if (votes >= 5000) return { level: 'high', label: '样本充足', color: '#1B7356' };
  if (votes >= 1000) return { level: 'medium', label: '样本一般', color: '#B45309' };
  if (votes > 0) return { level: 'low', label: '样本偏少', color: '#B42318' };
  return { level: 'none', label: '无数据', color: '#556B72' };
}

// 简单点评（基于 Elo 和定价）
function getReview(name, elo, price) {
  var parts = [];
  if (elo >= 1490) parts.push('顶尖水平');
  else if (elo >= 1470) parts.push('第一梯队');
  else if (elo >= 1440) parts.push('主流水平');
  else parts.push('一般水平');

  if (price && price.input > 0) {
    var total = price.input + price.output;
    if (total > 50) parts.push('价格昂贵');
    else if (total < 5) parts.push('极具性价比');
    else if (total < 15) parts.push('价格适中');
  } else {
    parts.push('需查官网定价');
  }
  return parts.join('，');
}

module.exports = {
  normalizeGPTDisplay: normalizeGPTDisplay,
  sanitizeVisible: sanitizeVisible,
  getDisplayName: getDisplayName,
  getProviderCN: getProviderCN,
  getConfidence: getConfidence,
  getReview: getReview,
  isDomestic: isDomestic,
  getProviderDisplay: getProviderDisplay,
};
