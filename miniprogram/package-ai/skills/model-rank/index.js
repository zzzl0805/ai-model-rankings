'use strict';
// 独立分包 SKILL：路径必须与 app.json.agent.skills[].path 及 createSkill 参数逐字符一致
var SKILL_PATH = 'package-ai/skills/model-rank';
var APIs = {
  getModelRanking: require('./apis/getModelRanking.js'),
  findModelForTask: require('./apis/findModelForTask.js'),
  searchModel: require('./apis/searchModel.js'),
  getFrontierBrief: require('./apis/getFrontierBrief.js')
};
var registered = false;
if (typeof wx !== 'undefined' && wx.modelContext && typeof wx.modelContext.createSkill === 'function') {
  var skill = wx.modelContext.createSkill('package-ai/skills/model-rank');
  Object.keys(APIs).forEach(function (name) {
    if (skill && typeof skill.registerAPI === 'function') skill.registerAPI(name, APIs[name]);
  });
  registered = true;
}
module.exports = { SKILL_PATH: SKILL_PATH, APIs: APIs, registered: registered };
