// 시공사례 정적 페이지 생성기
// Firebase(Firestore)에 등록된 프로젝트 앨범을 읽어서
//   /cases/index.html, /cases/<앨범ID>.html, /sitemap.xml 을 만듭니다.
// 검색엔진(네이버·구글)이 시공사례를 읽을 수 있게 하기 위한 용도입니다.
//
// 실행: node scripts/build-cases.mjs              (Firestore에서 직접 읽기)
//       node scripts/build-cases.mjs data.json    (저장된 JSON으로 만들기)

import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://www.de-for.com';
const PROJECT = 'designsoop-8ec07';
const API_KEY = 'AIzaSyA51xW8UXEsaL8GGzHVQSO3EY004oeenAo';
const PHONE = '010-6481-0856';
const KAKAO = 'https://open.kakao.com/o/scwVMz8h';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const CATS = {
  commercial: { ko: '상업공간 인테리어', en: 'COMMERCIAL' },
  residential: { ko: '주거공간 인테리어', en: 'RESIDENTIAL' },
  office: { ko: '사무실 공간 디자인', en: 'OFFICE' },
  partial: { ko: '부분공사 외', en: 'PARTIAL WORK' },
};
const CAT_ORDER = ['commercial', 'residential', 'office', 'partial'];

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- 데이터 읽기 ----------
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const val = (f) => (f ? f.stringValue ?? f.integerValue ?? f.timestampValue ?? f.doubleValue ?? '' : '');

async function listDocs(p) {
  const docs = [];
  let token = '';
  do {
    const u = `${BASE}/${p}?pageSize=300&key=${API_KEY}${token ? '&pageToken=' + token : ''}`;
    const r = await fetch(u);
    if (!r.ok) throw new Error(`Firestore ${r.status}: ${await r.text()}`);
    const j = await r.json();
    docs.push(...(j.documents || []));
    token = j.nextPageToken || '';
  } while (token);
  return docs;
}

async function loadFromFirestore() {
  const albums = [];
  for (const d of await listDocs('albums')) {
    const id = d.name.split('/').pop();
    const f = d.fields || {};
    const photos = (await listDocs(`albums/${id}/photos`))
      .map((p) => p.fields || {})
      .sort((a, b) => Number(val(a.order) || 0) - Number(val(b.order) || 0))
      .map((p) => ({ t: val(p.thumb) || val(p.src) || val(p.full), f: val(p.full) || val(p.src) || val(p.thumb) }));
    albums.push({ id, cat: val(f.cat), title: val(f.title), date: val(f.date), desc: val(f.desc), ph: photos });
  }
  return albums;
}

function loadFromFile(file) {
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  return j.out || j;
}

// ---------- 인테리어 정보 글 (posts/*.md) ----------
// 날짜가 미래인 글은 그날(한국시간) 새벽 자동 실행 때 공개됩니다.
const TODAY_KR = process.env.POST_DATE || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
function loadPosts() {
  const dir = path.join(ROOT, 'posts');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => /^[a-z0-9][a-z0-9-]*\.md$/.test(f) && f !== 'index.md')
    .map((f) => {
      const m = fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
      if (!m) { console.warn(`건너뜀(머리말 없음): ${f}`); return null; }
      const meta = {};
      for (const line of m[1].split('\n')) {
        const i = line.indexOf(':');
        if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      }
      return { slug: f.slice(0, -3), title: meta.title, date: meta.date, desc: meta.desc || '', image: meta.image || '', imageAlt: meta.imageAlt || meta.title, draft: meta.draft === 'true', body: m[2].trim() };
    })
    .filter((p) => p && p.title && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.body && !p.draft && p.date <= TODAY_KR)
    .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}
const POSTS = loadPosts();

function postHtml(text) {
  return text.split(/\n{2,}/).map((b) => {
    if (b.startsWith('## ')) {
      const [h, ...rest] = b.split('\n');
      return `<h2>${esc(h.slice(3))}</h2>${rest.length ? '\n' + postHtml(rest.join('\n')) : ''}`;
    }
    const img = b.match(/^!\[([^\]]*)\]\((https:\/\/\S+)\)$/);
    if (img) return `<figure><img src="${esc(img[2])}" alt="${esc(img[1])}" loading="lazy" decoding="async"><figcaption>${esc(img[1])}</figcaption></figure>`;
    const lines = b.split('\n');
    if (lines.every((l) => l.startsWith('- '))) return `<ul>${lines.map((l) => `<li>${esc(l.slice(2))}</li>`).join('')}</ul>`;
    return `<p>${lines.map(esc).join('<br>')}</p>`;
  }).join('\n');
}

// ---------- 페이지 템플릿 ----------
const STYLE = `
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Pretendard','Noto Sans KR',-apple-system,'Malgun Gothic',sans-serif;background:#f3eadc;color:#1d1611;line-height:1.6;word-break:keep-all}
a{color:inherit;text-decoration:none}
header{background:#1a140f;color:#f3eadc;padding:18px 24px}
header .in{max-width:1180px;margin:auto;display:flex;justify-content:space-between;align-items:center;gap:12px}
header .logo b{font-family:Georgia,serif;font-size:22px;letter-spacing:.04em}header .logo small{display:block;font-size:12px;opacity:.7}
header nav a{font-size:14px;margin-left:18px;opacity:.85}
main{max-width:1180px;margin:auto;padding:40px 24px 80px}
.crumb{font-size:13px;color:#7a6a5a;margin-bottom:18px}.crumb a{text-decoration:underline}
h1{font-size:clamp(26px,4vw,40px);line-height:1.3;margin-bottom:10px}
.lead{color:#5b4c3f;margin-bottom:28px;max-width:760px}
.tag{display:inline-block;font-size:12px;letter-spacing:.12em;color:#9b7447;margin-bottom:8px}
h2{font-size:24px;margin:44px 0 18px;padding-bottom:10px;border-bottom:1px solid rgba(155,116,71,.3)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:22px}
.card{background:#fffaf3;border-radius:22px;overflow:hidden;box-shadow:0 14px 36px rgba(0,0,0,.1);display:block;transition:.3s}
.card:hover{transform:translateY(-4px)}
.card img{width:100%;height:220px;object-fit:cover;display:block;background:#ddd}
.card div{padding:18px 20px}.card h3{font-size:18px;margin-bottom:4px}.card p{font-size:13px;color:#7a6a5a}
.story{background:#fffaf3;border-radius:20px;padding:24px 26px;margin:0 0 28px;max-width:860px;font-size:16px;line-height:1.85;color:#3a2e24}.story p+p{margin-top:10px}
.story h2{font-size:21px;margin:30px 0 12px}.story ul{margin:12px 0 12px 22px}.story figure{margin:22px 0}.story img{width:100%;max-height:680px;object-fit:contain;border-radius:14px;display:block}.story figcaption{font-size:13px;color:#7a6a5a;margin-top:6px}
.photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:18px}
.photos a{display:block;border-radius:18px;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,.12);background:#ddd}
.photos img{width:100%;height:100%;aspect-ratio:4/3;object-fit:cover;display:block}
.cta{margin-top:48px;background:#1a140f;color:#f3eadc;border-radius:26px;padding:34px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:18px}
.cta h2{border:0;margin:0 0 6px;padding:0;font-size:22px}.cta p{opacity:.8;font-size:14px}
.cta .btns{display:flex;gap:10px;flex-wrap:wrap}
.cta .btns a{padding:13px 22px;border-radius:999px;font-weight:700;font-size:15px}
.b1{background:#c7a46e;color:#1a140f}.b2{background:#ffd400;color:#1a140f}
.more{margin-top:36px}.more a{border:1px solid #9b7447;padding:12px 24px;display:inline-block;font-size:14px}
footer{background:#1a140f;color:#bfb2a3;font-size:13px;text-align:center;padding:28px 20px;line-height:1.8}
@media(max-width:640px){header nav{display:none}.photos{grid-template-columns:1fr}main{padding:28px 16px 60px}}
`;

function layout({ title, desc, url, image, body, jsonld }) {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="디자인숲">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
<meta property="og:locale" content="ko_KR">
<link rel="stylesheet" href="/cases/style.css">
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
</head>
<body>
<header><div class="in">
  <a class="logo" href="/"><b>DESIGN SOOP</b><small>디자인숲 · 인천 부평 인테리어</small></a>
  <nav><a href="/">홈</a><a href="/cases/">시공사례</a><a href="/#contact">상담문의</a><a href="tel:${PHONE.replace(/-/g, '')}">${PHONE}</a>${POSTS.length ? '<a href="/info/">인테리어 정보</a>' : ''}</nav>
</div></header>
<main>
${body}
<section class="cta">
  <div><h2>우리 공간도 이렇게 바꿀 수 있을까요?</h2><p>디자인숲이 상담부터 설계, 시공, 사후관리까지 직접 진행합니다.</p></div>
  <div class="btns"><a class="b1" href="tel:${PHONE.replace(/-/g, '')}">전화 상담 ${PHONE}</a><a class="b2" href="${KAKAO}" target="_blank" rel="noopener">카카오톡 상담</a></div>
</section>
</main>
<footer>디자인숲 | 인천광역시 부평구 부평동 910-7 102호 | 대표 임병태 | 전화 ${PHONE} | 사업자등록번호 689-12-02371<br>© ${new Date().getFullYear()} DESIGN SOOP. All rights reserved.</footer>
</body>
</html>
`;
}

const crumbLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
});

function casePage(a) {
  const base = CATS[a.cat] || { ko: '인테리어', en: 'PROJECT' };
  const full = /인테리어/.test(a.title);
  const cat = base;
  const name = full ? a.title : `${a.title} ${cat.ko}`;
  const url = `${SITE}/cases/${a.id}.html`;
  const n = a.ph.length;
  const title = `${name}${/시공사례/.test(name) ? '' : ' 시공사례'} | 디자인숲`;
  const desc = a.desc
    ? `${a.desc.replace(/\s+/g, ' ').slice(0, 120)} 디자인숲 상담 ${PHONE}`
    : `디자인숲이 직접 시공한 ${a.title} ${cat.ko} 사례입니다. 완성된 공간 사진 ${n}장을 확인해보세요. 인테리어 상담 ${PHONE}`;
  const photos = a.ph
    .map((p, i) => `<a href="${esc(p.f)}" target="_blank" rel="noopener"><img src="${esc(p.t)}" alt="${esc(`${name} 시공 사진 ${i + 1}`)}" loading="${i < 2 ? 'eager' : 'lazy'}" decoding="async"></a>`)
    .join('\n');
  const body = `
<p class="crumb"><a href="/">홈</a> › <a href="/cases/">시공사례</a> › <a href="/cases/#${a.cat}">${esc(cat.ko)}</a> › ${esc(a.title)}</p>
<span class="tag">${esc(cat.en)}</span>
<h1>${esc(name)}</h1>
<p class="lead">디자인숲이 직접 설계·시공한 <strong>${esc(name)}</strong> 사례입니다.${a.date ? ` (등록일 ${esc(a.date)})` : ''} 완성된 공간 사진 ${n}장을 확인해보세요. 사진을 누르면 크게 볼 수 있습니다.</p>
${a.desc ? `<div class="story">${a.desc.split(/\n+/).map((t) => `<p>${esc(t)}</p>`).join('\n')}</div>` : ''}
<div class="photos">
${photos}
</div>
<p class="more"><a href="/cases/#${a.cat}">← ${esc(cat.ko)} 사례 더 보기</a></p>`;
  const jsonld = [
    crumbLd([['홈', SITE + '/'], ['시공사례', SITE + '/cases/'], [a.title, url]]),
    {
      '@context': 'https://schema.org',
      '@type': 'ImageGallery',
      name: `${a.title} ${cat.ko}`,
      description: desc,
      url,
      datePublished: a.date || undefined,
      author: { '@type': 'Organization', name: '디자인숲', url: SITE + '/' },
      image: a.ph.map((p) => p.f),
    },
  ];
  return layout({ title, desc, url, image: a.ph[0]?.f, body, jsonld });
}

function indexPage(albums) {
  const url = `${SITE}/cases/`;
  const sections = CAT_ORDER.map((c) => {
    const list = albums.filter((a) => a.cat === c);
    if (!list.length) return '';
    const cards = list
      .map((a) => `<a class="card" href="/cases/${a.id}.html"><img src="${esc(a.ph[0]?.t || '')}" alt="${esc(`${a.title} ${CATS[c].ko}`)}" loading="lazy" decoding="async"><div><h3>${esc(a.title)}</h3><p>${esc(CATS[c].ko)} · 사진 ${a.ph.length}장</p></div></a>`)
      .join('\n');
    return `<h2 id="${c}">${esc(CATS[c].ko)} <small style="font-size:14px;color:#9b7447">${list.length}건</small></h2>\n<div class="grid">\n${cards}\n</div>`;
  }).join('\n');
  const body = `
<p class="crumb"><a href="/">홈</a> › 시공사례</p>
<span class="tag">OUR PROJECT</span>
<h1>디자인숲 인테리어 시공사례</h1>
<p class="lead">인천 부평 디자인숲이 직접 설계하고 시공한 상업공간·주거공간·사무실 인테리어와 부분공사 사례 ${albums.length}건을 모았습니다. 사례를 누르면 현장 사진을 모두 볼 수 있습니다.</p>
${sections}`;
  const jsonld = [
    crumbLd([['홈', SITE + '/'], ['시공사례', url]]),
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: '디자인숲 인테리어 시공사례',
      url,
      hasPart: albums.map((a) => ({ '@type': 'ImageGallery', name: a.title, url: `${SITE}/cases/${a.id}.html` })),
    },
  ];
  return layout({
    title: '시공사례 | 디자인숲 인천·부평 인테리어 - 상가·주거·사무실',
    desc: `디자인숲 인테리어 시공사례 ${albums.length}건. 상업공간, 주거공간, 사무실 인테리어와 부분공사 현장 사진을 확인하세요. 상담 ${PHONE}`,
    url,
    image: albums[0]?.ph[0]?.f,
    body,
    jsonld,
  });
}

function postPage(p) {
  const url = `${SITE}/info/${p.slug}.html`;
  const desc = p.desc || p.body.replace(/^## |^- /gm, '').replace(/\s+/g, ' ').slice(0, 120);
  const body = `
<p class="crumb"><a href="/">홈</a> › <a href="/info/">인테리어 정보</a> › ${esc(p.title)}</p>
<span class="tag">INTERIOR GUIDE</span>
<h1>${esc(p.title)}</h1>
<p class="lead">디자인숲 · ${esc(p.date)}</p>
<article class="story">
${p.image ? `<figure><img src="${esc(p.image)}" alt="${esc(p.imageAlt)}"><figcaption>${esc(p.imageAlt)}</figcaption></figure>` : ''}
${postHtml(p.body)}
</article>
<p class="more"><a href="/info/">← 인테리어 정보 더 보기</a> <a href="/cases/">시공사례 보기</a></p>`;
  const jsonld = [
    crumbLd([['홈', SITE + '/'], ['인테리어 정보', SITE + '/info/'], [p.title, url]]),
    {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: p.title,
      description: desc,
      url,
      datePublished: p.date,
      image: p.image || undefined,
      author: { '@type': 'Organization', name: '디자인숲', url: SITE + '/' },
    },
  ];
  return layout({ title: `${p.title} | 디자인숲`, desc, url, image: p.image, body, jsonld });
}

function infoIndexPage() {
  const url = `${SITE}/info/`;
  const body = `
<p class="crumb"><a href="/">홈</a> › 인테리어 정보</p>
<span class="tag">INTERIOR GUIDE</span>
<h1>인테리어 정보</h1>
<p class="lead">인천 부평 디자인숲이 정리한 인테리어 비용·공사 준비·업종별 안내 글입니다.</p>
<div class="grid">
${POSTS.map((p) => `<a class="card" href="/info/${p.slug}.html">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" loading="lazy">` : ''}<div><h3>${esc(p.title)}</h3><p>${esc(p.desc)}</p><p>${esc(p.date)}</p></div></a>`).join('\n')}
</div>`;
  return layout({
    title: '인테리어 정보 | 디자인숲 인천·부평 인테리어',
    desc: `인천 부평 디자인숲이 정리한 인테리어 비용, 공사 준비, 업종별 안내 글 ${POSTS.length}건입니다.`,
    url, body, jsonld: [crumbLd([['홈', SITE + '/'], ['인테리어 정보', url]])],
  });
}

// 첫 화면 메뉴 맨 오른쪽의 게시판 링크. 글이 없으면 숨김
const infoMenu = POSTS.length ? '<a href="/info/" target="_blank" rel="noopener">인테리어 정보</a>' : '';

function sitemap(albums) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    [`${SITE}/`, today, '1.0'],
    [`${SITE}/cases/`, today, '0.9'],
    [`${SITE}/consult/`, today, '0.8'],
    ...(POSTS.length ? [[`${SITE}/info/`, POSTS[0].date, '0.8']] : []),
    ...POSTS.map((p) => [`${SITE}/info/${p.slug}.html`, p.date, '0.7']),
    ...albums.map((a) => [`${SITE}/cases/${a.id}.html`, a.date || today, '0.7']),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, d, p]) => `  <url>\n    <loc>${esc(u)}</loc>\n    <lastmod>${d}</lastmod>\n    <priority>${p}</priority>\n  </url>`).join('\n')}
</urlset>
`;
}

// ---------- 실행 ----------
const src = process.argv[2];
let albums = src ? loadFromFile(src) : await loadFromFirestore();
// cases/extra.json: GitHub로 직접 넣은 시공사례. override:true 는 기존 사례의 제목·설명·사진을 바꿔 보여줌
const extraFile = path.join(ROOT, 'cases', 'extra.json');
for (const x of fs.existsSync(extraFile) ? JSON.parse(fs.readFileSync(extraFile, 'utf8')) : []) {
  const old = albums.find((a) => a.id === x.id);
  if (old) Object.assign(old, { title: x.title, desc: x.desc, ph: x.ph });
  else if (!x.override) albums.push(x);
}
albums = albums
  .filter((a) => a && a.id && a.title && Array.isArray(a.ph) && a.ph.length)
  .sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.title.localeCompare(b.title, 'ko'));

const dir = path.join(ROOT, 'cases');
fs.mkdirSync(dir, { recursive: true });
// 삭제된 앨범의 페이지 정리
for (const f of fs.readdirSync(dir)) {
  if (f.endsWith('.html') && f !== 'index.html' && !albums.some((a) => `${a.id}.html` === f)) fs.unlinkSync(path.join(dir, f));
}
fs.writeFileSync(path.join(dir, 'style.css'), STYLE.trim() + '\n');
fs.writeFileSync(path.join(dir, 'index.html'), indexPage(albums));
for (const a of albums) fs.writeFileSync(path.join(dir, `${a.id}.html`), casePage(a));
// 인테리어 정보 게시판
const infoDir = path.join(ROOT, 'info');
fs.rmSync(infoDir, { recursive: true, force: true });
if (POSTS.length) {
  fs.mkdirSync(infoDir, { recursive: true });
  fs.writeFileSync(path.join(infoDir, 'index.html'), infoIndexPage());
  for (const p of POSTS) fs.writeFileSync(path.join(infoDir, `${p.slug}.html`), postPage(p));
}
const homeFile = path.join(ROOT, 'index.html');
const home = fs.readFileSync(homeFile, 'utf8');
const nextHome = home.replace(/(<!-- INFO-MENU -->).*?(<!-- \/INFO-MENU -->)/g, (_, x, z) => x + infoMenu + z);
if (nextHome !== home) fs.writeFileSync(homeFile, nextHome);

fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap(albums));
console.log(`시공사례 ${albums.length}건, 인테리어 정보 ${POSTS.length}건 페이지 생성 완료`);
