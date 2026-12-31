// Both pages use the same assignments. Only the labels and explanations change.
(() => {
const english = document.documentElement.lang === 'en';
const text = (zh, en) => english ? en : zh;
const roles = {
  收银订单: 'Checkout', 库存采购: 'Stock & orders', 会员财务: 'Loyalty & finance',
  总部看板: 'HQ dashboard', 门店页面: 'Store screens', 审查: 'Code review',
  测试: 'Testing', 发布: 'Release', 交易与财务: 'Sales & finance', 页面: 'Web pages',
  测试与发布: 'Test & release', 主力开发: 'Developer', 支付订单: 'Payments',
  物流跟踪: 'Order tracking', AI客服: 'AI support', 商城页面: 'Storefront',
  商家后台: 'Seller tools', 物流与客服: 'Shipping & support', 文案: 'Copywriting',
  视频脚本: 'Video script', 官网: 'Website', 审稿: 'Editing', 文案与脚本: 'Copy & script',
  内容与官网: 'Content & web', Dot: 'Dot', Muse: 'Muse',
};
const skills = {
  按项目现写: 'Custom', 接口核对: 'API checks', 风险审查: 'Risk review',
  数字核对: 'Check figures', 发布检查: 'Release checks', 查资料: 'Research',
};
const costs = english ? { 中: 'medium', 贵: 'high', 便宜: 'low' } : { 中: '中等', 贵: '高', 便宜: '低' };
const M = (kind, role, tier, skill) => ({
  kind, role: text(role, roles[role]), skill: text(skill, skills[skill]),
  cost: tier === '外援' ? text('外援', 'Outside help') : text('模型成本：', 'Model cost: ') + costs[tier],
});
const TEAMS = {
  chain:{
    say:text('给 50 家连锁门店做一套管理系统：收银、库存、会员、财务，加总部看板', 'Build a system for our 50 stores. We need checkout, inventory, a loyalty program, accounting and a dashboard for head office.'),
    fastSay:text('四块业务同时开工，查资料派给外援，写和查分开', 'Start all four areas at once. Dot handles research, and a separate reviewer checks the code.'),
    fast:[
      M("dev","收银订单","贵","按项目现写"),
      M("dev","库存采购","中","按项目现写"),
      M("dev","会员财务","贵","按项目现写"),
      M("page","总部看板","中","接口核对"),
      M("page","门店页面","中","接口核对"),
      M("review","审查","贵","风险审查"),
      M("test","测试","便宜","数字核对"),
      M("test","发布","中","发布检查"),
      M("dot","Dot","外援","查资料")
    ],
    balanceSay:text('先打通收银和库存，再做会员、财务和看板', 'Connect checkout to inventory first. Then add loyalty, accounting and the dashboard.'),
    balance:[
      M("dev","交易与财务","贵","按项目现写"),
      M("dev","库存采购","中","按项目现写"),
      M("page","页面","中","接口核对"),
      M("review","审查","贵","风险审查"),
      M("test","测试与发布","便宜","数字核对")
    ],
    saveSay:text('一块一块排队做，管钱的地方仍用强模型把关', 'Build one part at a time. Keep a stronger model on review for anything involving money.'),
    save:[
      M("dev","主力开发","中","按项目现写"),
      M("review","审查","贵","风险审查"),
      M("test","测试","便宜","数字核对")
    ]
  },
  shop:{
    say:text('做一个跨境电商平台：多语言商城、支付、物流跟踪、商家后台和 AI 客服', 'Build an international marketplace with a multilingual storefront, payments, order tracking, seller tools and AI support.'),
    fastSay:text('商城、支付、物流和客服并行，外援去查各国规定', 'Build the storefront, payments, tracking and support in parallel while Muse looks up local rules.'),
    fast:[
      M("dev","支付订单","贵","按项目现写"),
      M("dev","物流跟踪","中","按项目现写"),
      M("dev","AI客服","中","按项目现写"),
      M("page","商城页面","中","接口核对"),
      M("page","商家后台","中","接口核对"),
      M("review","审查","贵","风险审查"),
      M("test","测试","便宜","数字核对"),
      M("muse","Muse","外援","查资料")
    ],
    balanceSay:text('先让一个国家能下单，再加语言、物流和客服', 'Get orders working in one country first. Then add languages, shipping and support.'),
    balance:[
      M("dev","支付订单","贵","按项目现写"),
      M("dev","物流与客服","中","按项目现写"),
      M("page","页面","中","接口核对"),
      M("review","审查","贵","风险审查"),
      M("test","测试","便宜","数字核对")
    ],
    saveSay:text('先做一种语言、一个国家，跑通再扩', 'Start with one language in one country. Expand once the whole order process works.'),
    save:[
      M("dev","主力开发","中","按项目现写"),
      M("review","审查","贵","风险审查"),
      M("test","测试","便宜","数字核对")
    ]
  },
  launch:{
    say:text('新品下个月上市：做市场调研、宣传文案、短视频脚本和官网', 'Our new product launches next month. We need market research, ad copy, a short video script and a website.'),
    fastSay:text('调研先交底，文案、视频和官网跟着同时做', 'Start with the research. Once the findings are in, work on the ads, script and website in parallel.'),
    fast:[
      M("dot","Dot","外援","查资料"),
      M("dev","文案","中","按项目现写"),
      M("dev","视频脚本","中","按项目现写"),
      M("page","官网","中","接口核对"),
      M("review","审稿","贵","按项目现写")
    ],
    balanceSay:text('一个人写文案和脚本，口径更统一', 'One writer handles both the ads and the script so they sound consistent.'),
    balance:[
      M("dev","文案与脚本","中","按项目现写"),
      M("page","官网","中","接口核对"),
      M("review","审稿","贵","按项目现写")
    ],
    saveSay:text('先出文案，再改成脚本和官网，排队做', 'Write the ad copy first, then adapt it for the video and the website in turn.'),
    save:[
      M("dev","内容与官网","便宜","按项目现写"),
      M("review","审稿","贵","按项目现写")
    ]
  },
  refund:{
    say:text('查一下网店退款金额为什么算错了', 'Find out why our online store calculated the wrong refund amount.'),
    special:text('这件活拆开也快不了，一个人查，一个人核对', 'Splitting this up won’t save time. One bot investigates and another checks the result.'),
    any:[
      M("dev","主力开发","贵","按项目现写"),
      M("review","审查","贵","风险审查")
    ]
  }
};

const $=s=>document.querySelector(s);
$('.art').innerHTML='<svg viewBox="0 0 640 490">'+
win(137,115,.54,-9,'dev',text('卡住了！','Stuck!'),BLUE)+win(514,75,.48,9,'test',text('谁验收？','Review?'),PINK)+
boss(138,300,.53,{eye:'joy',m:'smile',l:[-159,120],r:[146,80]})+
'<g class="float">'+ch('lead',334,372,.74,{eye:'cool',m:'smile',r:[161,-46],l:[-158,6]})+'</g>'+
ch('dev',545,318,.4,{m:'smile'})+ch('page',483,468,.37,{m:'smile'})+ch('rev',592,467,.38,{m:'smile'})+
g(312,433,1,rr(-86,-30,172,60,14,YEL,6)+tx(0,11,text('领导 bot','Lead bot'),32),-6)+'</svg>';
function avatar(k){
 const picture = k === 'owner' ? boss(60,49,.22,{eye:'joy',m:'smile'}) : ch(k==='review'?'rev':k,60,111,.28,{m:'smile'});
 return '<svg class="avatar" aria-hidden="true" viewBox="0 0 120 130">'+picture+'</svg>';
}
document.querySelectorAll('[data-kind]').forEach(e=>e.innerHTML=avatar(e.dataset.kind));
let task='chain',mode='balance';
function render(){
 const t=TEAMS[task],team=t.any||t[mode];
  $('#say').textContent=text('你说：“','You ask: “')+t.say+'”';
  $('#result').textContent=text(`领导 bot 安排 ${team.length} 位成员 · `, `The lead picks ${team.length} helpers · `)+(t.special||t[mode+'Say']);
  $('#team').innerHTML=team.map((m,i)=>`<div class="person" style="animation-delay:${i*45}ms">${avatar(m.kind)}<b>${m.role}</b>${m.cost}<br>${text('技能：','Skill: ')}${m.skill}</div>`).join('');
 document.querySelectorAll('[data-choice]').forEach(e=>e.setAttribute('aria-pressed',[task,mode].includes(e.dataset.choice)));
}
function choices(id,labels){
 for(const [key,label] of Object.entries(labels)){
  const b=document.createElement('button');
   if (Array.isArray(label)) {
     const [size, name] = label;
     const prefix = document.createElement('span');
     prefix.textContent = size;
     b.append(prefix, ' ', name);
   } else b.textContent=label;
   b.dataset.choice=key;
  b.onclick=()=>{if(id==='#jobs')task=key;else mode=key;render()};
  $(id).append(b);
 }
}
choices('#jobs',{
  chain:text('大型 · 连锁门店',['Large','Store chain']), shop:text('大型 · 跨境电商',['Large','Global shop']),
  launch:text('中型 · 新品上市',['Medium','Product launch']), refund:text('小型 · 退款算错',['Small','Refund error']),
});
choices('#modes',{fast:text('快','Fast'),balance:text('平衡','Balanced'),save:text('省','Budget')});
render();
document.querySelectorAll('.copy').forEach(btn=>{
  const label=btn.textContent;
  btn.onclick=async()=>{
   const p=document.getElementById(btn.dataset.copy || 'prompt');
   try{await navigator.clipboard.writeText(p.textContent);btn.textContent=text('已复制，发给 bot','Copied!')}
   catch{
    location.hash=btn.dataset.copy || 'join';
   const r=document.createRange();r.selectNodeContents(p);
   getSelection().removeAllRanges();getSelection().addRange(r);
    btn.textContent=text('已选中，请手动复制','Selected. Copy manually.');
   }
   setTimeout(()=>btn.textContent=label,2500);
  };
});
})();
