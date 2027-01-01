'use strict';
var rules = require('../../../utils/frontier-rules.js');
var SRC = {
  hf: 'Hugging Face 公开趋势信号', hn: 'Hacker News 公开榜', github: 'GitHub 公开搜索信号',
  news: '公开新闻源', cn_media: '中文媒体公开信号', baidu_hot: '百度热搜公开榜',
  openrouter: 'OpenRouter 公开信号', ranking_diff: '排行变化信号'
};
var EXPLAIN = {
  'hf:trending_new': 'Hugging Face 公开趋势模型 trendingScore 快照，越高越靠前；不是下载量或名次。',
  'hf:trendingScore_delta': 'Hugging Face 趋势分相较前一日的增量，不是绝对热度。',
  'hn:stories_24h': '过去 24 小时 Hacker News 相关讨论条目数。',
  'github:new_repo_stars_24h': 'GitHub 新近创建仓库过去 24 小时获得的 Star 数（指标定义，不代表已验证可用）。',
  'news:news_items_24h': '过去 24 小时公开新闻提及条数（不含正文）。',
  'news:items_24h': '过去 24 小时公开新闻提及条数（不含正文）。',
  'cn_media:qbitai_items_24h': '过去 24 小时量子位公开条目提及数（不含正文）。',
  'baidu_hot:baidu_hot_rank': '百度热搜公开榜采集时名次，数字越小越靠前。',
  'openrouter:new_model': 'OpenRouter 公开模型列表中新出现的模型标识。',
  'ranking_diff:new_model': '相较上一快照新进入公开排行的模型。',
  'ranking_diff:new_top20': '相较上一快照新进入前 20 的名次（采集时）。',
  'ranking_diff:rising': '相较上一快照的排名上升幅度（位）。'
};
var CONCLUSION = {
  model_hf: 'Hugging Face 公开趋势出现模型仓库；官方模型卡/定价等信息待回源确认。',
  model_generic: '公开模型线索；具体类型与官方信息待回源确认。',
  model_openrouter: 'OpenRouter 出现模型标识；官方定价与可用性待回源确认。',
  model_heat: 'Hugging Face 趋势分较前一日上升；变化原因待官方信息确认。',
  oss: 'GitHub 出现仓库信号；仓库性质、许可证与可用性待确认。',
  ranking: '公开名次数据出现变化；具体原因与官方说明待确认。',
  discussion: '公开讨论或媒体报道中出现相关线索；是否对应具体模型或产品发布待确认。',
  industry: '百度热搜出现相关词条，属于行业热点，不代表模型发布。',
  other: '公开信号雷达出现新动态；等待官方回源确认。'
};
var UNCONF = {
  model_hf: ['官方网页或模型卡是否确认', '模型参数、能力与基准表现', '许可证与价格/可用性'],
  model_generic: ['官方网页或模型卡是否确认', '模型参数、能力与基准表现', '许可证与价格/可用性'],
  model_openrouter: ['官方定价与可用性', '模型能力与上下文限制', '是否为正式上架'],
  model_heat: ['热度上升对应的具体变化', '是否有官方发布或更新', '模型能力与价格是否变化'],
  oss: ['仓库性质与可用性', '许可证与维护活跃度', '是否为可用的模型/工具'],
  ranking: ['变化对应的具体模型/版本', '变化原因与持续性', '官方是否说明'],
  discussion: ['是否对应具体模型或产品发布', '是否存在官方来源确认'],
  industry: ['是否对应具体模型或产品发布', '是否存在官方来源确认'],
  other: ['是否对应具体模型或产品发布', '是否存在官方来源确认']
};
var CONFIRM = {
  model_hf: ['官方博客或模型卡', '定价/API 页面', '公开评测或名次收录'],
  model_generic: ['官方博客或模型卡', '定价/API 页面', '公开评测或名次收录'],
  model_openrouter: ['厂商官方页面', '官方模型卡或文档', '公开评测或实测'],
  model_heat: ['官方更新说明或模型卡', '版本记录或定价页', '后续名次/评测变化'],
  oss: ['仓库 README/Release', '许可证文件', '官方或社区评测'],
  ranking: ['官方发布或更新说明', '公开评测/模型卡', '持续多期数据'],
  discussion: ['官方渠道或权威来源', '后续前沿动态收录'],
  industry: ['官方渠道或权威来源', '后续前沿动态收录'],
  other: ['官方渠道或权威来源', '后续前沿动态收录']
};
var LENS = {
  model: [
    { name: '关注者', text: '值得留意的新模型线索，官方信息待回源确认' },
    { name: '工程师', text: '若官方确认，留意模型卡、许可证、推理成本与基准；当前不可用于生产选型' },
    { name: '投资人', text: '新的模型/项目关注信号，不构成投资建议' }
  ],
  oss: [
    { name: '关注者', text: '值得留意的开源项目线索，官方信息待回源确认' },
    { name: '工程师', text: '若确认可用，留意许可证、维护活跃度与文档；当前不可用于生产选型' },
    { name: '投资人', text: '开源项目关注信号，不构成投资建议' }
  ],
  model_heat: [
    { name: '关注者', text: '趋势分日增，是否有新版本或发布待确认' },
    { name: '工程师', text: '若确认更新，再核对能力/价格变化；当前仅作观察' },
    { name: '投资人', text: '竞争格局观察线索，不构成投资建议' }
  ],
  ranking: [
    { name: '关注者', text: '名次变化可能反映模型热度或新模型出现' },
    { name: '工程师', text: '若确认是新模型上榜，再比较能力与成本；当前仅作观察' },
    { name: '投资人', text: '竞争格局变化的观察线索，不构成投资建议' }
  ],
  industry: [
    { name: '关注者', text: '了解行业关注点与热度，不等于模型发布' },
    { name: '工程师', text: '对工程选型关联较弱，仅作行业背景' },
    { name: '投资人', text: '行业情绪/市场关注信号，不构成投资建议' }
  ]
};
function statusLabel(s) { return s === 'new' ? '新线索' : (s === 'rising' ? '升温' : '观察'); }
function lensFor(kind) {
  if (kind === 'oss') return LENS.oss;
  if (kind === 'model_heat') return LENS.model_heat;
  if (kind === 'ranking') return LENS.ranking;
  if (kind === 'model_hf' || kind === 'model_generic' || kind === 'model_openrouter') return LENS.model;
  return LENS.industry;
}
function decorateLead(it, signals) {
  var ids = it.sourceIds || [];
  var labels = it.sourceLabels || [];
  var sigs = (signals || []).filter(function (s) { return s && ids.indexOf(s.source) >= 0; });
  var brief = rules.leadBrief(it, sigs);
  var sourceList = ids.map(function (id, i) { return { id: id, label: labels[i] || id, note: SRC[id] || '公开信号' }; });
  var obs = rules.leadObserved(it.observedAt);
  var matched = it.matched === true;
  var platformMatched = it.platformMatched === true;
  var score = Math.round(Number(it.score) || 0);
  var sl = statusLabel(it.status);
  var title = rules.leadTitle(it.query, ids);
  var org = rules.leadOrg(it.query, ids);
  var rawList = rules.leadSignalList(sigs, ids);
  var signalList = rawList.map(function (x) {
    return { id: x.id, name: x.name, valueText: x.valueText, explain: Object.prototype.hasOwnProperty.call(EXPLAIN, x.code) ? EXPLAIN[x.code] : '公开信号指标。' };
  });
  var concl = CONCLUSION[brief.kind] || CONCLUSION.other;
  if (brief.multi) concl = '多源信号（' + labels.join('、') + '）：' + concl;
  var reason = signalList.length
    ? ('公开信号：' + signalList[0].name + (signalList[0].valueText ? ' ' + signalList[0].valueText : '') + '（' + brief.confLabel + '）；' + brief.fact + '。')
    : (brief.fact + '。');
  return {
    key: it.key,
    query: it.query,
    title: title,
    org: org,
    orgInTitle: !!(org && title.toLowerCase().indexOf(org.toLowerCase()) === 0),
    score: score,
    status: it.status,
    statusLabel: sl,
    sources: labels.join(' · '),
    sourceList: sourceList,
    signalList: signalList,
    observedShort: obs.short,
    observedText: obs.text,
    observedLabel: obs.label,
    matched: matched,
    platformMatched: platformMatched,
    matchLabel: matched ? '匹配官方候选（未核实）' : '待核实',
    platformLabel: platformMatched ? '匹配平台候选（未核实）' : '暂无平台候选匹配',
    cat: brief.kind,
    catLabel: brief.catLabel,
    bucket: brief.bucket,
    stage: brief.stage,
    stageLabel: brief.stageLabel,
    confLabel: brief.confLabel,
    fact: brief.fact,
    care: brief.care,
    conclusion: title + '：' + concl,
    unconfirmed: UNCONF[brief.kind] || UNCONF.other,
    confirmSignals: CONFIRM[brief.kind] || CONFIRM.other,
    lensList: lensFor(brief.kind),
    nextStep: brief.kind === 'discussion' || brief.kind === 'industry' || brief.kind === 'other'
      ? '可作为行业背景观察；如出现官方来源，再作为正式前沿内容查看（本页不提供关注或订阅操作）。'
      : '建议等待官方确认；可复制关键词备用，并留意后续前沿动态（本页不提供关注或订阅操作）。',
    reason: reason
  };
}
module.exports = { decorateLead: decorateLead, statusLabel: statusLabel };
