// 디자인숲 유튜브(@de-for) 새 쇼츠를 videos/extra.json 에 자동으로 추가합니다.
// 실패해도 홈페이지 다른 작업이 멈추지 않도록 오류는 기록만 합니다.
import fs from 'node:fs';
import path from 'node:path';

const CHANNEL = 'UCbvDnyS95KozWaIziDxUvLQ';
const SINCE = '2026-12-30T00:00:00';   // 이 날짜 뒤에 올라온 쇼츠만 자동 추가
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FILE = path.join(ROOT, 'videos', 'extra.json');
const un = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

try {
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`);
  if (!r.ok) throw new Error(`유튜브 목록 ${r.status}`);
  const xml = await r.text();
  const list = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const have = new Set(list.map((v) => v.videoId));
  const add = [];
  for (const [, e] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const pick = (re) => (e.match(re) || [])[1] || '';
    const id = pick(/<yt:videoId>([\w-]{11})<\/yt:videoId>/);
    const link = pick(/<link rel="alternate" href="([^"]+)"/);
    const published = pick(/<published>([^<]+)</);
    if (!id || have.has(id) || !link.includes('/shorts/') || published < SINCE) continue;
    const clean = un(pick(/<title>([^<]*)<\/title>/)).replace(/#\S+/g, '').trim();
    const [title, ...rest] = clean.split('|').map((x) => x.trim()).filter(Boolean);
    if (!title) continue;
    add.push({ videoId: id, title, desc: rest.join(' · ') || '디자인숲 시공 영상' });
  }
  if (add.length) fs.writeFileSync(FILE, JSON.stringify([...add, ...list], null, 1));
  console.log(`새 쇼츠 ${add.length}개 추가 (전체 ${list.length + add.length}개)`);
} catch (e) {
  console.log('::warning::쇼츠 목록 갱신 건너뜀: ' + e.message);
}
