'use strict';
const $ = id => document.getElementById(id);
const channels = ['uvu1.me', 'Zenn', 'Qiita'];
const statuses = ['下書き', '公開済み', '更新あり'];
const samples = [
  ['小さな CMS をつくる', 'building-chibi-cms', '🌱', '#e6eed7', ['uvu1.me', 'Zenn']],
  ['Cloudflare Workers で始める個人開発', 'hello-cloudflare-workers', '☁️', '#e0edf5', ['Zenn', 'Qiita']],
  ['Pocket ID でログインをシンプルに', 'pocket-id-notes', '🔑', '#f5ead0', []],
  ['Markdown と暮らすための小さな工夫', 'my-markdown-workflow', '📓', '#e9e4f1', ['uvu1.me']],
  ['GitHub Actions のワークフロー設計メモ', 'github-actions-workflows', '⚙️', '#e2ebeb', []],
  ['自分のサイトに記事を集める', 'personal-site-articles', '🪴', '#efeadc', ['uvu1.me', 'Qiita']]
];
const storageKey = 'chibi-ui-mock-v1';
function readArticles() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(stored) && stored.length) return stored;
  } catch { /* Browser storage can be unavailable for local files. */ }
  return samples.map(([title, slug, icon, color, sites], index) => ({
    title, slug, icon, color, version: 2, updated: new Date(2026, 11, 3-index, 10, 24).toISOString(),
    body: '## ' + title + '\n\n' + ['原稿は一度だけ書いて、好きな場所に届けたい。個人サイトと投稿サービスをつなぐ CMS を作り始めました。','実際に試した手順と、あとで見返したいポイントをまとめます。'][Number(index > 0)] + '\n\n## 作業メモ\n\n- 試したことを記録する\n- 次に取り組むことを整理する',
    published: Object.fromEntries(sites.map(site => [site, index === 0 ? 1 : 2]))
  }));
}
let articles = readArticles();
let filter = 'すべて', current, fresh, timer;
function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify(articles)); return true; }
  catch { return false; }
}
function el(tag, cls, value) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value !== undefined) node.textContent = value;
  return node;
}
function status(a) {
  const versions = Object.values(a.published);
  if (!versions.length) return 0;
  return versions.some(v => v !== a.version) ? 2 : 1;
}
function list() {
  articles.sort((a,b) => b.updated.localeCompare(a.updated));
  const latest = articles[0];
  $('featuredTitle').textContent = latest.title;
  $('featuredMeta').textContent = latest.slug + '  ·  ' + statuses[status(latest)];
  $('count').textContent = articles.length;
  $('filters').replaceChildren(...['すべて', ...statuses].map(name => {
    const btn = el('button', name === filter ? 'on' : '', name);
    btn.setAttribute('aria-pressed', String(name === filter));
    btn.onclick = () => {filter = name; list();};
    return btn;
  }));
  const query = $('query').value.trim().toLowerCase();
  const matches = articles.filter(a => (filter === 'すべて' || statuses[status(a)] === filter) && (a.title + ' ' + a.slug).toLowerCase().includes(query));
  $('rows').replaceChildren(...matches.map(a => {
    const row = el('button','row'), name = el('span','article-name'), tile = el('span','tile',a.icon);
    tile.style.backgroundColor = a.color;
    tile.setAttribute('aria-hidden','true');
    const text = el('span'), sites = el('span','channels');
    text.append(el('strong','',a.title),el('span','slug',a.slug));
    name.append(tile,text);
    Object.keys(a.published).forEach(site => sites.append(el('span','channel',site)));
    if (!sites.childElementCount) sites.textContent = '—';
    row.append(name,el('span','pill p'+status(a),statuses[status(a)]),sites,el('span','date',new Date(a.updated).toLocaleDateString('ja-JP')));
    row.onclick = () => openEditor(a);
    return row;
  }));
  if (!matches.length) $('rows').append(el('p','empty','該当する記事がありません'));
}
function mode(preview) {
  $('body').hidden = preview;
  $('preview').hidden = !preview;
  $('editTab').classList.toggle('on',!preview);
  $('viewTab').classList.toggle('on',preview);
  if (preview) {
    const nodes = [];
    let items;
    for (const line of $('body').value.split('\n')) {
      const heading = /^(#{1,6})\s+(.+)/.exec(line);
      if (line.startsWith('- ')) {
        if (!items) {items = el('ul'); nodes.push(items);}
        items.append(el('li','',line.slice(2)));
      } else {
        items = null;
        if (heading) nodes.push(el('h'+heading[1].length,'',heading[2]));
        else if (line.trim()) nodes.push(el('p','',line));
      }
    }
    $('preview').replaceChildren(...nodes);
  }
}
function openEditor(article) {
  fresh = !article;
  current = article || {title:'',body:'',slug:'article-'+Date.now().toString(36),icon:'📝',color:'#e4eddf',version:0,published:{}};
  $('title').value = current.title; $('body').value = current.body;
  $('library').hidden = true; $('editor').hidden = false; mode(false);
  window.scrollTo(0,0); $('title').focus();
}
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(timer); timer = setTimeout(() => $('toast').textContent = '', 3000);
}
function changed() {return $('title').value.trim() !== current.title || $('body').value !== current.body;}
function save() {
  if (!$('title').value.trim()) {toast('タイトルを入力してください'); $('title').focus(); return false;}
  if (fresh || changed()) {
    current.title = $('title').value.trim();
    current.body = $('body').value;
    current.version++;
    current.updated = new Date().toISOString();
    if (fresh) articles.unshift(current);
    fresh = false;
  }
  return true;
}
function releaseOptions() {
  const choices = [...$('dest').querySelectorAll('input:checked')].map(box => box.value);
  $('scopeLabel').hidden = !choices.includes('Qiita') || current.published.Qiita !== undefined;
  $('confirm').disabled = choices.length === 0;
  return choices;
}
$('publish').onclick = () => {
  if (!save()) return;
  const saved = persist();
  $('dest').replaceChildren(...channels.map(site => {
    const label = el('label','choice'), box = el('input');
    box.type = 'checkbox'; box.value = site; box.checked = site in current.published;
    box.onchange = releaseOptions; label.append(box,site); return label;
  }));
  $('scope').value = current.scope || '全体公開';
  releaseOptions(); $('release').showModal();
  if (!saved) toast('下書きをこのタブに一時保存しました');
};
$('confirm').onclick = () => {
  const choices = releaseOptions();
  if (choices.includes('Qiita') && !current.published.Qiita) current.scope = $('scope').value;
  choices.forEach(site => {current.published[site] = current.version;});
  const saved = persist();
  $('release').close(); showLibrary();
  toast(choices.join('・') + (saved ? ' に反映しました（モック）' : ' に反映しました（このタブのみ）'));
};
function showLibrary() {
  $('library').hidden = false; $('editor').hidden = true; list(); window.scrollTo(0,0);
}
$('save').onclick = () => {if (save()) toast(persist() ? '下書きを保存しました' : 'このタブに一時保存しました');};
$('back').onclick = () => {if (!changed() || window.confirm('未保存の編集を破棄して記事一覧に戻りますか？')) showLibrary();};
$('resume').onclick = () => openEditor(articles[0]);
$('create').onclick = () => openEditor();
$('query').oninput = list;
$('viewTab').onclick = () => mode(true);
$('editTab').onclick = () => mode(false);
list();

// A small pixel-art writing desk, drawn at its native pixel resolution.
function drawDesk() {
  const ctx = $('desk').getContext('2d');
  const rect = (x,y,w,h,color) => {ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const poly = (points,color) => {
    ctx.fillStyle=color;ctx.beginPath();
    points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.closePath();ctx.fill();
  };
  const dark='#192f25', shadow='#527451', mid='#88a778', light='#c4d9a3', cream='#e2ebc7', bright='#d7eea7';
  // Stepped desktop and vintage display.
  rect(13,94,211,3,dark);rect(22,91,194,3,mid);
  rect(65,18,80,52,dark);rect(62,19,80,48,shadow);rect(64,16,76,49,light);
  rect(68,19,67,42,cream);rect(71,22,61,35,dark);rect(74,25,55,29,'#365740');
  rect(79,31,3,2,bright);rect(82,33,3,2,bright);rect(79,35,3,2,bright);rect(87,35,15,2,light);
  rect(79,42,29,2,mid);rect(79,47,19,2,mid);rect(100,47,4,2,bright);
  rect(124,62,7,2,shadow);rect(96,67,14,7,mid);rect(89,73,29,3,light);
  poly([[69,78],[130,78],[141,88],[61,88]],cream);rect(61,88,80,3,shadow);
  for(let y=0;y<2;y++)for(let x=0;x<11;x++)rect(72+x*5-y*2,80+y*3,3,2,mid);
  // A leafy plant, a stack of notebooks, and a mug.
  rect(39,62,2,17,mid);
  for(const [x,y,dir] of [[40,61,1],[39,66,-1],[41,55,1],[38,53,-1],[40,47,1]]){
    poly([[x,y+9],[x+dir*3,y],[x+dir*12,y-5],[x+dir*10,y+2]],dir>0?light:mid);
    rect(x,y+4,2,9,mid);
  }
  rect(29,74,23,4,cream);rect(31,78,19,10,light);rect(33,88,15,3,mid);
  rect(166,87,39,4,mid);rect(169,83,38,4,cream);rect(166,79,35,4,shadow);
  rect(175,63,16,14,cream);rect(177,77,12,2,mid);rect(191,65,5,2,light);rect(194,67,2,5,light);rect(191,72,4,2,light);
  rect(177,61,12,2,mid);rect(181,55,2,4,mid);rect(183,51,2,4,mid);
  for(const [x,y] of [[35,18],[157,30],[210,48]]){rect(x,y,2,6,light);rect(x-2,y+2,6,2,light);}
}
drawDesk();
