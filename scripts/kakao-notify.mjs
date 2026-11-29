// 상담 신청 → 대표님 개인 카카오톡("나에게 보내기") 알림
// Firestore inquiries 중 kakao == false 인 문서를 찾아 카톡으로 보내고 kakao:true 로 표시합니다.
// GitHub Actions(kakao-notify.yml)에서 5분마다 실행됩니다.
//
// 필요한 GitHub Secrets
//   KAKAO_REST_KEY        카카오 개발자 앱의 REST API 키
//   KAKAO_REFRESH_TOKEN   www.de-for.com/kakao/ 에서 발급받은 리프레시 토큰
//   KAKAO_CLIENT_SECRET   (선택) 앱에서 Client Secret 을 켠 경우만

import crypto from 'node:crypto';

const PROJECT = 'designsoop-8ec07';
const API_KEY = 'AIzaSyA51xW8UXEsaL8GGzHVQSO3EY004oeenAo';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const SITE = 'https://www.de-for.com/';

const REST = (process.env.KAKAO_REST_KEY || '').trim();
const SECRET_RT = (process.env.KAKAO_REFRESH_TOKEN || '').trim();
const CSECRET = (process.env.KAKAO_CLIENT_SECRET || '').trim();

if (!REST || !SECRET_RT) {
  console.log('카카오 설정(KAKAO_REST_KEY, KAKAO_REFRESH_TOKEN)이 아직 없어 건너뜁니다.');
  process.exit(0);
}

// ---------- 토큰 보관 (Kakao 가 리프레시 토큰을 새로 주면 암호화해서 Firestore 에 저장) ----------
const KEY = crypto.createHash('sha256').update(`defor|${REST}|${CSECRET}|${SECRET_RT}`).digest();
const SRC = crypto.createHash('sha256').update(SECRET_RT).digest('hex').slice(0, 16);
const enc = (t) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const out = Buffer.concat([c.update(t, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), out]).toString('base64');
};
const dec = (b) => {
  const buf = Buffer.from(b, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', KEY, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
};

async function fs(method, path, body) {
  const sep = path.includes('?') ? '&' : '?';
  const r = await fetch(`${BASE}${path}${sep}key=${API_KEY}`, {
    method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Firestore ${method} ${path} ${r.status}: ${await r.text()}`);
  return r.json();
}

async function storedToken() {
  try {
    const d = await fs('GET', '/system/kakao');
    const f = d?.fields || {};
    if (f.src?.stringValue === SRC && f.rt?.stringValue) return dec(f.rt.stringValue);
  } catch (e) { console.log('저장된 토큰 없음/읽기 실패:', e.message); }
  return SECRET_RT;
}

async function saveToken(rt) {
  await fs('PATCH', '/system/kakao?updateMask.fieldPaths=rt&updateMask.fieldPaths=src&updateMask.fieldPaths=updated', {
    fields: { rt: { stringValue: enc(rt) }, src: { stringValue: SRC }, updated: { timestampValue: new Date().toISOString() } },
  });
  console.log('새 리프레시 토큰을 저장했습니다.');
}

async function accessToken() {
  const rt = await storedToken();
  const p = new URLSearchParams({ grant_type: 'refresh_token', client_id: REST, refresh_token: rt });
  if (CSECRET) p.set('client_secret', CSECRET);
  const r = await fetch('https://kauth.kakao.com/oauth/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' }, body: p,
  });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error('카카오 토큰 갱신 실패: ' + JSON.stringify(j) + ' → www.de-for.com/kakao/ 에서 다시 연결하세요.');
  if (j.refresh_token) await saveToken(j.refresh_token);
  return j.access_token;
}

async function sendMemo(at, text) {
  const tpl = {
    object_type: 'text', text: text.slice(0, 200),
    link: { web_url: SITE, mobile_web_url: SITE }, button_title: '홈페이지 열기',
  };
  const r = await fetch('https://kapi.kakao.com/v2/api/talk/memo/default/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${at}`, 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: new URLSearchParams({ template_object: JSON.stringify(tpl) }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.result_code !== 0) throw new Error('카톡 전송 실패: ' + JSON.stringify(j));
}

const v = (f) => (f ? f.stringValue ?? f.integerValue ?? f.timestampValue ?? '' : '');

function message(f) {
  const L = ['📩 디자인숲 상담 신청'];
  if (v(f.type) || v(f.location) || v(f.budget) || v(f.contract)) {
    if (v(f.type)) L.push(`업종: ${v(f.type)}`);
    if (v(f.location)) L.push(`위치: ${v(f.location)}`);
    if (v(f.budget)) L.push(`금액: ${v(f.budget)}`);
    if (v(f.contract)) L.push(`계약: ${v(f.contract)}`);
  } else if (v(f.msg)) {
    L.push(v(f.msg).slice(0, 90));
  }
  const nm = v(f.name);
  L.push(`연락처: ${v(f.phone)}${nm && !nm.startsWith('(') ? ` (${nm})` : ''}`);
  L.push(`접수: ${v(f.date)}${v(f.source) && v(f.source) !== 'consult' ? ' · ' + v(f.source) : ''}`);
  return L.join('\n');
}

async function pending() {
  const res = await fs('POST', ':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'inquiries' }],
      where: { fieldFilter: { field: { fieldPath: 'kakao' }, op: 'EQUAL', value: { booleanValue: false } } },
      limit: 20,
    },
  });
  return (res || []).map((x) => x.document).filter(Boolean);
}

const docs = await pending();
console.log(`새 상담 ${docs.length}건`);
if (docs.length) {
  const at = await accessToken();
  for (const d of docs) {
    const path = d.name.split('/documents')[1];
    await sendMemo(at, message(d.fields || {}));
    await fs('PATCH', `${path}?updateMask.fieldPaths=kakao&updateMask.fieldPaths=kakaoAt`, {
      fields: { kakao: { booleanValue: true }, kakaoAt: { timestampValue: new Date().toISOString() } },
    });
    console.log('전송 완료:', path);
  }
} else {
  // 상담이 없어도 2주에 한 번 정도는 토큰을 갱신해 만료(2개월)를 막습니다.
  const d = await fs('GET', '/system/kakao').catch(() => null);
  const last = Date.parse(d?.fields?.checked?.timestampValue || 0);
  if (Date.now() - last > 14 * 864e5) {
    await accessToken();
    await fs('PATCH', '/system/kakao?updateMask.fieldPaths=checked', {
      fields: { checked: { timestampValue: new Date().toISOString() } },
    });
    console.log('토큰 상태 점검 완료');
  }
}
