// 每個 t()/bi() 用到的中文都要有英文；檢查漏翻
const fs=require('fs'),vm=require('vm');const c={localStorage:{getItem(){},setItem(){}},navigator:{language:'zh'},document:{documentElement:{},querySelectorAll:()=>[]}};vm.createContext(c);vm.runInContext(fs.readFileSync('public/js/i18n.js','utf8')+';this.EN=EN',c);let miss=new Set();
for(const f of['screen','play','shared','tut','film'])for(const m of fs.readFileSync(`public/js/${f}.js`,'utf8').replace(/\/\/.*$/gm,'').replace(/\/\*.*?\*\//g,'').matchAll(/'([^'\n]*[一-龥][^'\n]*)'/g))if(!(m[1] in c.EN)&&!/^(年獸 Nian|中英並列|中文)$|<button|退 10 步 \$/.test(m[1]))miss.add(f+': '+m[1]);
for(const f of['index','screen','play'])for(const m of fs.readFileSync(`public/${f}.html`,'utf8').matchAll(/data-i18n="([^"]+)"/g))if(!(m[1] in c.EN))miss.add(f+'.html: '+m[1]);
const Q=require(process.cwd()+'/server/questions.js');if(!Q.every(q=>q.length===6&&q.every(Boolean)))miss.add('題庫');console.log("漏翻:", miss.size ? [...miss] : "無"); if (miss.size) process.exit(1);
