// 실행: node harness/personal.e2e.mjs            (이 리포의 index.html·manifest.json·sw.js)
//       STAFF_ROOT=<폴더> node harness/personal.e2e.mjs   (다른 사본 — 수정 전 코드에서 실패하는지 확인용)
//   Playwright는 이 리포에 없다 — 본체 리포(Prepaid_PWA)의 node_modules를 그대로 쓴다.
// beta.61 "밥장부 개인용 앱" 정리 검증(사용자 결정 2026-11-22):
//   ① 이름(직원용 → 밥장부 개인용)·manifest(id·start_url·scope·아이콘 불변) ② 핵심 안내 두 줄(홈 맨 위 늘·처음 화면·음식점 등록 창)
//   ③ 예전 형식 백업 복원·localStorage 키 불변 ④ 금액·날짜를 알아볼 수 없는 기록 — 조용히 0원·오늘로 바꾸지 않고 원래 값 그대로 보관·알림·고치기·지우기
//   ⑤ 내장 예시 음식점 목록 제거 ⑥ 화면에 '베타'·'직원용' 글자 없음.
// 외부 요청은 전부 끊고(127.0.0.1만) 중계 서버(/api/**)·zipmap·가게 색인(storeidx/**)은 목으로 대신한다. 기기 기본 팝업은 0회여야 한다.
import { chromium } from '/Users/spacenulmaru/Prepaid_PWA/node_modules/playwright/index.mjs';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.STAFF_ROOT ? resolve(process.env.STAFF_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  const file = p === '/' ? '/index.html' : p;
  try {
    const body = readFileSync(ROOT + file);
    const ext = (file.match(/\.[a-z]+$/) || [''])[0];
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'text/html; charset=utf-8' });
    res.end(body);
  } catch (_) { res.writeHead(404); res.end('nf'); }
});
await new Promise(r => srv.listen(0, r));
const base = 'http://127.0.0.1:' + srv.address().port + '/';
const KEY = 'bapjangbu_staff_v1';

let pass = 0, fail = 0;
const fails = [];
const ok = (c, m) => { if (c) { pass++; console.log('✅ ' + m); } else { fail++; fails.push(m); console.log('❌ ' + m); } };
const cors = { 'Access-Control-Allow-Origin': '*' };

const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayOff = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const TODAY = ymd(dayOff(0));
const PAST = ymd(dayOff(-3));

const st = (id, name, dong = '', extra = {}) => ({ id, name, dong, source: '자유입력', createdAt: TODAY, ...extra });
const tx = (id, storeId, type, amount, date = TODAY, memo = '') => ({ id, storeId, type, amount, date, memo, inputMethod: '버튼' });
const D = (stores, transactions, region = '서울 광진구') => ({ settings: { region }, stores, transactions });

const NOTE1 = '공식 잔액은 음식점 태블릿이 기준이에요.';
const NOTE2 = '여기 금액과 잔액은 내가 직접 적는 개인 기록이에요.';

// ---- 목 서버 ----
const mock = { restaurants: () => ({ status: 200, body: [] }) };
const browser = await chromium.launch();
async function newCtx(viewport) {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: viewport || { width: 390, height: 844 } });
  await ctx.route(u => !/^http:\/\/127\.0\.0\.1[:/]/.test(String(u)), route => route.abort());
  await ctx.route('**/storeidx/**', r => r.fulfill({ status: 404, headers: cors, body: 'nf' }));
  await ctx.route('**/zipmap/**', r => r.fulfill({ status: 404, headers: cors, body: 'nf' }));
  await ctx.route('**/api/**', async r => {
    const u = new URL(r.request().url());
    if (u.pathname.endsWith('/api/restaurants')) {
      const out = mock.restaurants(u);
      return r.fulfill({ status: out.status, contentType: 'application/json', headers: cors, body: JSON.stringify(out.body) });
    }
    if (u.pathname.endsWith('/api/registered-list')) return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ restaurants: [] }) });
    return r.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: '{}' });
  });
  return ctx;
}
const pageErrors = [];
let dialogs = 0;
async function openApp(ctx, data, extraLs) {
  const page = await ctx.newPage();
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('dialog', d => { dialogs++; d.dismiss().catch(() => {}); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  if (data !== undefined || extraLs) {
    await page.evaluate(([k, v, extra]) => {
      if (v !== null) localStorage.setItem(k, v);
      for (const [kk, vv] of Object.entries(extra || {})) localStorage.setItem(kk, vv);
    }, [KEY, data === undefined ? null : (typeof data === 'string' ? data : JSON.stringify(data)), extraLs || null]);
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
  await page.waitForTimeout(150);
  return page;
}
const storedRaw = page => page.evaluate(k => localStorage.getItem(k), KEY);
const stored = async page => JSON.parse(await storedRaw(page));
const toastText = page => page.evaluate(() => document.getElementById('toast').textContent);
const visible = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return !!(e && e.offsetParent !== null && e.getBoundingClientRect().height > 0); }, sel);
const askOpen = page => page.evaluate(() => document.getElementById('modal-ask').classList.contains('show'));
const innerOf = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : ''; }, sel);
const homeTotal = page => page.evaluate(() => document.getElementById('home-total').textContent);
async function section(name, fn) {
  console.log('\n── ' + name);
  try { await fn(); } catch (e) { ok(false, name + ' — 예외: ' + String(e.message || e).split('\n')[0]); }
}
async function restoreFile(page, name, text) {
  await page.evaluate(() => showScreen('screen-manage'));
  await page.setInputFiles('#restore-file', { name, mimeType: 'application/json', buffer: Buffer.from(text, 'utf8') });
  await page.waitForTimeout(200);
}
async function download(page, clickSel) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click(clickSel)]);
  if (!dl) return null;
  const path = await dl.path();
  return { name: dl.suggestedFilename(), text: readFileSync(path, 'utf8') };
}

/* ================= ① 이름 · manifest ================= */
await section('① 이름·manifest', async () => {
  const m = JSON.parse(readFileSync(ROOT + '/manifest.json', 'utf8'));
  ok(m.name === '밥장부 개인용', 'manifest name = "밥장부 개인용" — 지금: ' + m.name);
  ok(/개인용/.test(m.short_name) && m.short_name.length <= 12, 'manifest short_name에 "개인용"이 들고 아이콘 아래에 들어갈 만큼 짧다 — 지금: ' + m.short_name);
  ok(!/직원/.test(m.name + m.short_name + m.description), 'manifest 이름·설명에 "직원"이 없다');
  ok(/공식 잔액은 음식점 태블릿/.test(m.description || ''), 'manifest 설명에도 "공식 잔액은 음식점 태블릿"이 있다');
  // 바꾸면 이미 설치한 홈 화면 앱이 다른 앱이 된다 — 예전 값 그대로(id는 원래 없음)
  ok(!('id' in m), 'manifest id는 예전처럼 없다(없으면 start_url로 계산 — 그대로 둠)');
  ok(m.start_url === '.' && m.scope === '.', 'manifest start_url·scope 그대로 "."');
  ok(JSON.stringify(m.icons.map(i => i.src)) === JSON.stringify(['icon-192.png', 'icon-512.png', 'icon-maskable-512.png']), '아이콘 경로 그대로');
  const sw = readFileSync(ROOT + '/sw.js', 'utf8');
  ok(/const CACHE_PREFIX = 'bapjangbu-staff-';/.test(sw), '서비스워커 캐시 접두사는 그대로(옛 캐시 정리 규칙 유지)');
  ok(/'bapjangbu-staff-v(\d+)'/.test(sw) && +sw.match(/'bapjangbu-staff-v(\d+)'/)[1] >= 11, '서비스워커 캐시 이름을 v11 이상으로 올렸다');
  const html = readFileSync(ROOT + '/index.html', 'utf8');
  ok(/<meta name="apple-mobile-web-app-title" content="밥장부 개인용">/.test(html), '아이폰 홈 화면 이름도 "밥장부 개인용"');

  const ctx = await newCtx();
  const page = await openApp(ctx);
  ok(/^밥장부 개인용( \(베타\))?$/.test(await page.title()), '탭 제목 = "밥장부 개인용"(+ 단계 꼬리표) — 지금: ' + await page.title());
  ok(/<title>밥장부 개인용<\/title>/.test(readFileSync(ROOT + '/index.html', 'utf8')), 'HTML의 <title>은 "밥장부 개인용" 그대로(꼬리표는 화면에서만 붙인다)');
  ok(/밥장부 개인용/.test(await innerOf(page, '#screen-setup h1')), '처음 화면 제목 = "밥장부 개인용"');
  ok(/직원·손님 누구나/.test(await innerOf(page, '#screen-setup')), '처음 화면이 "직원·손님 누구나 쓸 수 있어요"를 알린다');
  await page.evaluate(() => { document.getElementById('setup-region').value = '서울 광진구'; });
  await page.click('#btn-setup-done'); await page.waitForTimeout(100);
  ok(/개인용/.test(await innerOf(page, '#appbar')) && !/직원용/.test(await innerOf(page, '#appbar')), '머리글 표시 = "밥장부 개인용"');
  await ctx.close();
});

/* ================= ② 핵심 안내 ================= */
await section('② 핵심 안내 — 처음 화면', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx);
  const t = await innerOf(page, '#screen-setup');
  ok(t.includes(NOTE1) && t.includes(NOTE2), '처음 화면에 핵심 안내 두 줄이 보인다');
  await ctx.close();
});
await section('② 핵심 안내 — 홈(늘 보임·맨 위·닫기 없음)', async () => {
  for (const vp of [{ width: 360, height: 740 }, { width: 412, height: 915 }]) {
    const ctx = await newCtx(vp);
    const page = await openApp(ctx, D([st('s0', '만리성')], [tx('t0', 's0', '충전', 9000)]));
    const t = await innerOf(page, '#screen-home');
    ok(t.includes(NOTE1) && t.includes(NOTE2), vp.width + '폭 홈에 핵심 안내 두 줄이 보인다');
    const geo = await page.evaluate(([n1]) => {
      const note = [...document.querySelectorAll('#screen-home *')].find(e => e.children.length === 0 && e.innerText && e.innerText.includes(n1));
      const box = note && (note.closest('.personal-note') || note.parentElement);
      const sky = document.querySelector('#screen-home .sky-card');
      if (!box || !sky) return null;
      const r = box.getBoundingClientRect(), s = sky.getBoundingClientRect();
      return { top: r.top, h: r.height, skyTop: s.top, btn: box.querySelectorAll('button').length, inView: r.top >= 0 && r.bottom <= innerHeight, overflow: document.documentElement.scrollWidth > innerWidth };
    }, [NOTE1]);
    ok(!!geo && geo.top < geo.skyTop, vp.width + '폭: 안내가 홈 맨 위(전체 남은 선금 카드보다 위)에 있다');
    ok(!!geo && geo.inView, vp.width + '폭: 첫 화면 안에 보인다(스크롤 없이)');
    ok(!!geo && geo.h <= 90, vp.width + '폭: 화면을 많이 차지하지 않는다 — 높이 ' + (geo && Math.round(geo.h)) + 'px');
    ok(!!geo && geo.btn === 0, vp.width + '폭: 닫기 버튼이 없다(늘 보인다)');
    ok(!!geo && !geo.overflow, vp.width + '폭: 가로 넘침 없음');
    // 다른 화면을 다녀와도 그대로
    await page.evaluate(() => { showScreen('screen-manage'); showScreen('screen-home'); });
    ok((await innerOf(page, '#screen-home')).includes(NOTE1), vp.width + '폭: 관리 화면을 다녀와도 안내가 남아 있다');
    await ctx.close();
  }
});
await section('② 핵심 안내 — 음식점 등록 창 · 같은 문구 한 곳에서', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([], []));
  await page.evaluate(() => openStoreModal());
  await page.waitForTimeout(150);
  const t = await innerOf(page, '#modal-store');
  ok(t.includes(NOTE1) && t.includes(NOTE2), '음식점 등록 창에 핵심 안내 두 줄이 보인다');
  const src = readFileSync(ROOT + '/index.html', 'utf8');
  const n1 = src.split(NOTE1).length - 1, n2 = src.split(NOTE2).length - 1;
  ok(n1 === 1 && n2 === 1, '핵심 안내 문구는 소스에 한 번만 적혀 있다(한 상수에서 나온다) — ' + n1 + '·' + n2 + '회');
  ok(!/내가 적은 개인 기록이에요 — 공식 잔액은 음식점 태블릿에서 확인하세요/.test(src), '예전 한 줄 안내 문구는 남아 있지 않다');
  await ctx.close();
});

/* ================= ③ 예전 형식 백업 복원 · 저장 키 불변 ================= */
await section('③ 예전 형식 백업 복원·새 백업 파일', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('x0', '지울가게')], [tx('x1', 'x0', '충전', 1000)]));
  // 예전 판(beta.60)이 내려준 모양 그대로 — JSON.stringify(db, null, 2), 파일 이름 '밥장부백업_…'
  const old = D([st('s0', '만리성', '능동', { source: '검색', restaurantId: '3040000-101-2020-00001' }), st('s1', '강경불고기')],
    [tx('t0', 's0', '충전', 27000, PAST, '11월분'), tx('t1', 's0', '사용', 9000, TODAY), { ...tx('t2', 's1', '충전', 18000), inputMethod: '자연어' }], '서울 광진구');
  await restoreFile(page, '밥장부백업_2026-10-01.json', JSON.stringify(old, null, 2));
  ok(await askOpen(page), '예전 이름의 백업 파일도 복원 확인창이 뜬다');
  await page.click('#ask-ok'); await page.waitForTimeout(150);
  ok(JSON.stringify(await stored(page)) === JSON.stringify(old), '예전 형식 백업이 한 글자도 바뀌지 않고 그대로 들어온다');
  const keys = await page.evaluate(() => Object.keys(localStorage).sort());
  ok(keys.length === 1 && keys[0] === KEY, '저장 키는 예전 그대로 "' + KEY + '" 하나 — 지금: ' + keys.join(','));
  const dl = await download(page, '#btn-backup');
  ok(!!dl && /^밥장부개인용_백업_\d{4}-\d{2}-\d{2}\.json$/.test(dl.name), '새 백업 파일 이름 = 밥장부개인용_백업_날짜.json — 지금: ' + (dl && dl.name));
  ok(!!dl && JSON.stringify(JSON.parse(dl.text)) === JSON.stringify(old), '새 백업 파일 안의 형식·값은 예전과 같다');
  const keys2 = await page.evaluate(() => Object.keys(localStorage).sort());
  ok(JSON.stringify(keys2) === JSON.stringify([KEY, KEY + '_backup_at']), '백업 뒤 보조 키도 예전 그대로(_backup_at) — 지금: ' + keys2.join(','));
  await ctx.close();
});

/* ================= ④ 읽지 못한 기록 ================= */
const BAD = () => D([st('s0', '만리성'), st('s1', '강경불고기')], [
  tx('t0', 's0', '충전', 50000, PAST, '정상'),
  tx('t1', 's0', '충전', null),
  tx('t2', 's0', '충전', 9000.9),
  tx('t3', 's1', '충전', 12000, '날짜오류', '날짜가 깨짐'),
  tx('t4', 's1', '사용', ''),
  tx('t5', 's1', '충전', 7000, PAST),
]);
await section('④ 읽지 못한 기록 — 조용히 0원·오늘로 바꾸지 않는다', async () => {
  const ctx = await newCtx();
  const data = BAD();
  const page = await openApp(ctx, data);
  const raw0 = JSON.stringify(data);
  ok(await homeTotal(page) === '57,000원', '읽을 수 있는 기록만 잔액에 넣는다(50,000+7,000) — 지금: ' + await homeTotal(page));
  ok(await storedRaw(page) === raw0, '여는 것만으로는 저장소를 고쳐 쓰지 않는다');
  ok(await visible(page, '#banner-rescue') && /4건/.test(await innerOf(page, '#banner-rescue')) && /고치거나 지워/.test(await innerOf(page, '#banner-rescue')), '맨 위 알림 띠가 "읽지 못한 기록 4건 — 고치거나 지워 주세요"를 알린다');
  const mem = await page.evaluate(() => db.transactions.map(t => t.id + ':' + t.amount + ':' + t.date).join(','));
  ok(mem === 't0:50000:' + PAST + ',t5:7000:' + PAST, '정상 기록은 예전과 똑같이 읽는다 — ' + mem);
  // 알림 띠 → 관리 화면 목록
  await page.click('#btn-unread-go'); await page.waitForTimeout(100);
  ok(await page.evaluate(() => document.querySelector('.screen.active').id) === 'screen-manage', '[고치러 가기]가 관리 화면으로 데려간다');
  const ut = await innerOf(page, '#mgmt-unread');
  ok(/읽지 못한 기록 4건/.test(ut), '관리 화면에 "읽지 못한 기록 4건" 묶음이 보인다');
  ok(/9000\.9/.test(ut) && /날짜오류/.test(ut) && /비어 있음/.test(ut), '원래 적힌 값(9000.9·날짜오류·비어 있음)을 그대로 보여준다');
  // 다른 기록을 저장해도 읽지 못한 기록의 원래 값은 저장소에 그대로 남는다
  await page.evaluate(() => { inputState.storeId = 's0'; inputState.type = '사용'; inputState.amount = ''; showScreen('screen-input'); });
  await page.click('.keypad button[data-k="5"]'); await page.click('.keypad button[data-k="00"]'); await page.click('.keypad button[data-k="0"]');
  await page.click('#btn-save-tx'); await page.waitForTimeout(150);
  const s1 = await stored(page);
  const byId = id => s1.transactions.find(t => t.id === id);
  ok(s1.transactions.length === 7, '다른 기록을 저장해도 기록 수가 줄지 않는다(6+1) — ' + s1.transactions.length);
  ok(byId('t1') && byId('t1').amount === null && byId('t2').amount === 9000.9 && byId('t3').date === '날짜오류' && byId('t4').amount === '', '저장 뒤에도 원래 값(null·9000.9·날짜오류·빈 값)이 그대로 남는다');
  ok(JSON.stringify(byId('t0')) === JSON.stringify(data.transactions[0]), '정상 기록은 저장 뒤에도 한 글자도 바뀌지 않는다');
  await page.evaluate(() => showScreen('screen-manage'));
  const dl = await download(page, '#btn-backup');
  const bk = dl && JSON.parse(dl.text);
  ok(!!bk && bk.transactions.find(t => t.id === 't3').date === '날짜오류' && bk.transactions.find(t => t.id === 't1').amount === null, '백업 파일에도 읽지 못한 기록이 원래 값 그대로 담긴다');
  await ctx.close();
});
await section('④ 읽지 못한 기록 — 고치기·지우기', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, BAD());
  await page.evaluate(() => showScreen('screen-manage'));
  await page.click('.unread-row[data-id="t3"] .u-fix'); await page.waitForTimeout(80);
  ok(/읽지 못한 기록 고치기/.test(await innerOf(page, '#modal-tx')), '고치기 창 제목 = "읽지 못한 기록 고치기"');
  ok(/날짜오류/.test(await innerOf(page, '#tx-edit-orig')), '고치기 창에 원래 적힌 날짜(날짜오류)를 보여준다');
  ok(await page.inputValue('#tx-edit-date') === '' && await page.inputValue('#tx-edit-amount') === '12000', '알아볼 수 없는 날짜 칸은 비워 두고(오늘로 짐작하지 않음) 읽을 수 있는 금액은 채운다');
  await page.click('#btn-tx-save'); await page.waitForTimeout(80);
  ok(/날짜를 골라/.test(await toastText(page)) && (await stored(page)).transactions.find(t => t.id === 't3').date === '날짜오류', '날짜를 비운 채 저장하면 막고 원래 값은 그대로');
  await page.fill('#tx-edit-date', PAST);
  await page.click('#btn-tx-save'); await page.waitForTimeout(150);
  const s = await stored(page);
  ok(s.transactions.find(t => t.id === 't3').date === PAST && s.transactions.find(t => t.id === 't3').amount === 12000, '고친 날짜로 저장된다');
  ok(await page.evaluate(() => totalBalance()) === 69000, '고친 기록은 잔액에 들어간다(57,000+12,000) — 지금: ' + await page.evaluate(() => totalBalance()));
  ok(/읽지 못한 기록 3건/.test(await innerOf(page, '#mgmt-unread')), '목록이 3건으로 줄어든다');
  // 금액 칸이 비어 있는 기록 고치기
  await page.click('.unread-row[data-id="t1"] .u-fix'); await page.waitForTimeout(80);
  ok(await page.inputValue('#tx-edit-amount') === '', '알아볼 수 없는 금액 칸은 비워 둔다(0원으로 짐작하지 않음)');
  await page.click('#btn-tx-save'); await page.waitForTimeout(80);
  ok((await stored(page)).transactions.find(t => t.id === 't1').amount === null, '금액을 넣지 않으면 저장하지 않는다');
  // 지우기
  await page.click('#btn-tx-delete'); await page.waitForTimeout(80);
  ok(await askOpen(page) && /잔액은 그대로/.test(await innerOf(page, '#modal-ask')), '지우기는 앱 안 창으로 "잔액은 그대로"를 알리고 묻는다');
  await page.click('#ask-ok'); await page.waitForTimeout(150);
  ok(!(await stored(page)).transactions.some(t => t.id === 't1'), '지운 기록은 저장소에서 사라진다');
  ok(await page.evaluate(() => totalBalance()) === 69000, '지워도 잔액은 그대로');
  // 나머지(t2·t4)도 정리하면 알림 띠와 묶음이 사라진다
  for (const id of ['t2', 't4']) {
    await page.evaluate(id => openTxModal(id), id); await page.waitForTimeout(50);
    await page.click('#btn-tx-delete'); await page.waitForTimeout(50);
    await page.click('#ask-ok'); await page.waitForTimeout(100);
  }
  ok(await innerOf(page, '#mgmt-unread') === '' && !(await visible(page, '#banner-rescue')), '다 정리하면 읽지 못한 기록 묶음과 알림 띠가 사라진다');
  ok((await stored(page)).transactions.length === 3, '남은 기록 3건(t0·t3·t5)');
  await ctx.close();
});
await section('④ 읽지 못한 기록 — 백업 파일 복원에서도 같은 원칙', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('x0', '지울가게')], []));
  const data = BAD();
  await restoreFile(page, '밥장부백업_2026-11-01.json', JSON.stringify(data));
  const askT = await innerOf(page, '#modal-ask');
  ok(/알아볼 수 없는 기록 4건/.test(askT) && /원래 값 그대로/.test(askT), '복원 확인창이 "알아볼 수 없는 기록 4건은 원래 값 그대로 가져와요"를 알린다');
  await page.click('#ask-ok'); await page.waitForTimeout(150);
  const s = await stored(page);
  ok(s.transactions.length === 6 && s.transactions.find(t => t.id === 't2').amount === 9000.9, '복원 뒤에도 읽지 못한 기록이 원래 값 그대로 저장된다(예전: 9,000원으로 고쳐 저장)');
  ok(await page.evaluate(() => totalBalance()) === 57000, '복원 뒤 잔액은 읽을 수 있는 기록만으로 계산한다');
  ok(await visible(page, '#banner-rescue'), '복원 뒤 알림 띠가 보인다');
  await ctx.close();
});
await section('④ 정상 자료는 예전과 같다', async () => {
  const ctx = await newCtx();
  const data = D([st('s0', '만리성', '능동', { restaurantId: 'R1', source: '검색' })],
    [tx('t0', 's0', '충전', 0), tx('t1', 's0', '충전', '9000'), tx('t2', 's0', '사용', 4000, PAST), tx('t3', 's0', '충전', 100000000)]);
  const page = await openApp(ctx, data);
  ok(!(await visible(page, '#banner-rescue')), '정상 자료(0원·숫자 문자열·1억 원)에는 알림 띠가 없다');
  ok(await homeTotal(page) === '100,005,000원', '정상 자료의 잔액 계산은 예전과 같다 — 지금: ' + await homeTotal(page));
  await page.evaluate(() => saveDB());
  const s = await stored(page);
  ok(JSON.stringify(s.transactions.map(t => t.amount)) === JSON.stringify([0, 9000, 4000, 100000000]), '저장 모습도 예전과 같다(숫자 문자열 "9000"은 예전처럼 9000으로)');
  await page.evaluate(() => showScreen('screen-manage'));
  ok(await innerOf(page, '#mgmt-unread') === '', '관리 화면에 읽지 못한 기록 묶음이 없다');
  await ctx.close();
});

/* ================= ⑤ 내장 예시 음식점 목록 없음 ================= */
await section('⑤ 예시 목록 없음', async () => {
  mock.restaurants = () => ({ status: 500, body: { error: 'down' } });
  const ctx = await newCtx();
  const page = await openApp(ctx, D([], [], '서울 광진구'));
  ok(await page.evaluate(() => typeof SAMPLE_STORES === 'undefined'), '내장 예시 목록(SAMPLE_STORES)이 코드에 없다');
  ok(!/테크노초밥|워커힐냉면|아차산보리밥|화양리백반/.test(readFileSync(ROOT + '/index.html', 'utf8')), '예시 가게 이름이 소스에 남아 있지 않다');
  await page.evaluate(() => openStoreModal());
  await page.waitForTimeout(150);
  const t0 = await innerOf(page, '#store-search-result');
  ok(/음식점 이름이나 동네 이름을 입력해 보세요/.test(t0), '검색 전에는 빈 화면이 아니라 안내 문구가 보인다');
  await page.fill('#store-search', '불고기');
  await page.waitForTimeout(900);
  const t = await innerOf(page, '#store-search-result');
  ok(!/강경불고기/.test(t) && !/예시/.test(t), '광진구에서 실시간 검색이 안 돼도 예시 가게를 섞지 않는다');
  ok(/이 이름으로 바로 등록/.test(t), '대신 "이 이름으로 바로 등록" 길이 있다');
  mock.restaurants = () => ({ status: 200, body: [] });
  await ctx.close();
});

/* ================= ⑥ 화면에 '직원용' 없음 · '베타'는 꼬리표 자리에만 ================= */
await section('⑥ 화면 글자', async () => {
  const ctx = await newCtx();
  const bad = /베타|beta|직원용|PoC/i;
  // (베타) 꼬리표(.brand-tag)와 앱 정보의 이름·버전 줄은 빼고 본다 — 그 밖의 글자에 손으로 친 "베타"가 없어야 한다(2026-12-23 꼬리표 도입)
  const bodyText = page => page.evaluate(() => {
    const els = [...document.querySelectorAll('.brand-tag, #appinfo-name, #appinfo-version')]; const keep = els.map(e => e.textContent);
    els.forEach(e => { e.textContent = ''; }); const t = document.body.innerText; els.forEach((e, i) => { e.textContent = keep[i]; }); return t;
  });
  const page = await openApp(ctx);
  const seen = [];
  seen.push(['처음 화면', await bodyText(page)]);
  await page.evaluate(() => { document.getElementById('setup-region').value = '서울 광진구'; });
  await page.click('#btn-setup-done'); await page.waitForTimeout(100);
  await page.evaluate(() => { localStorage.setItem('bapjangbu_staff_v1', JSON.stringify({ settings: { region: '서울 광진구' }, stores: [{ id: 's0', name: '만리성', dong: '', source: '자유입력', createdAt: '2026-11-01' }], transactions: [{ id: 't0', storeId: 's0', type: '충전', amount: 9000, date: '2026-11-01', memo: '', inputMethod: '버튼' }] })); loadDB(); showScreen('screen-home'); });
  seen.push(['홈', await bodyText(page)]);
  await page.evaluate(() => showScreen('screen-manage'));
  seen.push(['관리', await bodyText(page)]);
  await page.evaluate(() => openStoreModal()); await page.waitForTimeout(150);
  seen.push(['음식점 등록 창', await bodyText(page)]);
  await page.click('#btn-store-close');
  await page.evaluate(() => openTxModal('t0')); await page.waitForTimeout(50);
  seen.push(['기록 수정 창', await bodyText(page)]);
  for (const [where, text] of seen) { const m = text.match(bad); ok(!m, where + ': 꼬리표 자리 말고는 "베타"·"직원용" 글자가 없다' + (m ? ' — 찾음: ' + m[0] : '')); }
  await ctx.close();
});

/* ================= ⑦ 관리 화면의 약관·방침 링크 줄 ================= */
await section('⑦ 약관·방침 링크', async () => {
  const TERMS = 'https://app.bapjangbu.com/docs/terms.html';
  const PRIV = 'https://app.bapjangbu.com/docs/privacy.html';
  for (const vp of [{ width: 360, height: 740 }, { width: 412, height: 915 }]) {
    const ctx = await newCtx(vp);
    // 새 탭으로 열리는 문서는 실제 서버 대신 목으로(나중에 건 경로가 먼저 걸린다)
    await ctx.route('https://app.bapjangbu.com/docs/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>doc</title><p>doc</p>' }));
    const page = await openApp(ctx, D([st('s0', '만리성')], [tx('t0', 's0', '충전', 9000)]));
    const csp = [];
    page.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text()); });
    await page.evaluate(() => showScreen('screen-manage'));
    const info = await page.evaluate(() => {
      const box = document.getElementById('mgmt-legal');
      if (!box) return null;
      const card = document.getElementById('btn-backup').closest('.card');
      const notes = [...card.querySelectorAll('.privacy-note')].filter(e => e !== box);
      const afterNotes = notes.every(n => n.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING);
      box.scrollIntoView({ block: 'center' });
      const links = [...box.querySelectorAll('a')].map(a => {
        const r = a.getBoundingClientRect(); const cs = getComputedStyle(a);
        return { text: a.innerText.trim(), href: a.getAttribute('href'), target: a.getAttribute('target'), rel: (a.getAttribute('rel') || '').split(/\s+/), h: r.height, fs: parseFloat(cs.fontSize), color: cs.color };
      });
      const br = box.getBoundingClientRect();
      return { inCard: card.contains(box), inManage: !!box.closest('#screen-manage'), afterNotes, links, text: box.innerText,
        fs: parseFloat(getComputedStyle(box).fontSize), right: br.right, overflow: document.documentElement.scrollWidth > innerWidth, vw: innerWidth };
    });
    const w = vp.width + 'px: ';
    ok(!!info, w + '관리 화면에 약관·방침 줄(#mgmt-legal)이 있다');
    if (info) {
      ok(info.inManage && info.inCard && info.afterNotes, w + '"데이터 관리" 카드 안, 안내 줄들 뒤에 있다');
      ok(info.links.length === 2, w + '링크가 정확히 2개 — 지금 ' + info.links.length);
      const [a, b] = info.links;
      ok(a && a.text === '이용약관' && a.href === TERMS, w + '첫 링크 = 이용약관 → ' + TERMS + (a ? ' — 지금 ' + a.text + ' ' + a.href : ''));
      ok(b && b.text === '개인정보처리방침' && b.href === PRIV, w + '둘째 링크 = 개인정보처리방침 → ' + PRIV + (b ? ' — 지금 ' + b.text + ' ' + b.href : ''));
      ok(info.links.every(l => l.target === '_blank' && l.rel.includes('noopener')), w + '두 링크 모두 새 탭(target=_blank)·rel=noopener');
      ok(info.text.includes('이 앱은 내가 적는 개인 기록장이에요.') && info.text.includes('공식 잔액은 음식점 기기가 기준이고, 운영자는 기록의 정확성을 보증하지 않아요.'), w + '안내 문장이 그대로 보인다');
      ok(!/시범/.test(info.text), w + '"시범 운영"이라는 말이 없다');
      ok(info.fs >= 14 && info.links.every(l => l.fs >= 14), w + '글자 ≥14px(다른 안내 줄과 같은 기준) — ' + info.fs);
      ok(info.links.every(l => l.h >= 44), w + '링크의 누르는 자리 높이 ≥44px — ' + info.links.map(l => Math.round(l.h)).join('/'));
      ok(!info.overflow && info.right <= info.vw, w + '가로 넘침 없음');
    }
    // 실제로 눌러 새 탭이 열리는지(meta CSP가 탐색을 막지 않는지)
    const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 5000 }).catch(() => null), page.click('#mgmt-legal a[href$="terms.html"]')]);
    ok(!!popup, w + '[이용약관]을 누르면 새 탭이 열린다');
    if (popup) {
      await popup.waitForLoadState('domcontentloaded').catch(() => {});
      ok(popup.url() === TERMS, w + '새 탭 주소 = ' + TERMS + ' — 지금 ' + popup.url());
      ok(await popup.evaluate(() => window.opener === null), w + '새 탭에서 window.opener가 없다(noopener)');
      await popup.close();
    }
    ok(csp.length === 0, w + '보안 정책(CSP) 위반 메시지 없음' + (csp.length ? ' — ' + csp[0] : ''));
    ok(await page.evaluate(() => document.querySelector('.screen.active').id) === 'screen-manage', w + '원래 탭은 관리 화면 그대로');
    await ctx.close();
  }
});

await section('⑧ 문장으로 입력 — 선택 기능(기본 끔, 사용자 지시 2026-12-23)', async () => {
  const NL = KEY + '_nl';
  const data = D([st('s0', '만리성', '능동')], [tx('t0', 's0', '충전', 27000, PAST)]);
  for (const vp of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
    const w = '[' + vp.width + 'px] ';
    const ctx = await newCtx(vp);
    const page = await openApp(ctx, data);
    ok(!(await visible(page, '#nl-input')) && !(await visible(page, '#btn-nl-parse')) && !(await visible(page, '#btn-nl-voice')), w + '기본: 홈에 문장 입력 칸·[인식하기]·[말로 입력]이 보이지 않는다');
    const homeText = await innerOf(page, '#screen-home');
    ok(!/문장으로 입력|음성인식|말로 입력|인식하기/.test(homeText), w + '기본: 홈 글자에 문장 입력·음성 안내가 없다');
    ok(/전체 남은 선금/.test(homeText) && (await homeTotal(page)) === '27,000원' && /만리성/.test(homeText), w + '기본: 전체 남은 선금과 내 음식점은 그대로 보인다');
    ok(await page.evaluate(k => localStorage.getItem(k), NL) === null, w + '기본: 보조 키가 없다(꺼짐)');
    const before = await storedRaw(page);
    // 관리 화면의 선택 기능 카드
    await page.click('#tabbar button[data-screen="screen-manage"]'); await page.waitForTimeout(100);
    ok(await visible(page, '#mgmt-nl') && await visible(page, '#btn-nl-toggle'), w + '관리 화면에 [선택 기능] 카드와 버튼이 있다');
    ok((await innerOf(page, '#btn-nl-toggle')).trim() === '켜기' && /지금: 꺼짐/.test(await innerOf(page, '#mgmt-nl-state')), w + '꺼진 상태: 버튼 [켜기]·"지금: 꺼짐"');
    const geo = await page.evaluate(() => { const b = document.getElementById('btn-nl-toggle').getBoundingClientRect(); return { h: b.height, right: b.right, vw: document.documentElement.clientWidth, over: document.documentElement.scrollWidth > document.documentElement.clientWidth }; });
    ok(geo.h >= 40 && geo.right <= geo.vw && !geo.over, w + '버튼 높이 40px 이상·가로 넘침 없음 — ' + JSON.stringify(geo));
    await page.click('#btn-nl-toggle'); await page.waitForTimeout(100);
    ok(await page.evaluate(k => localStorage.getItem(k), NL) === '1', w + '[켜기] → 보조 키 "1"');
    ok((await innerOf(page, '#btn-nl-toggle')).trim() === '끄기' && /지금: 켜짐/.test(await innerOf(page, '#mgmt-nl-state')), w + '켠 상태: 버튼 [끄기]·"지금: 켜짐"');
    ok(/켰어요/.test(await toastText(page)), w + '켰다는 알림');
    ok((await storedRaw(page)) === before, w + '켜도 장부(원본 키)는 한 글자도 바뀌지 않는다');
    await page.click('#tabbar button[data-screen="screen-home"]'); await page.waitForTimeout(100);
    ok(await visible(page, '#nl-input') && await visible(page, '#btn-nl-parse') && await visible(page, '#btn-nl-voice'), w + '켜면 홈에 문장 입력 칸·버튼이 보인다');
    // 켠 상태에서 예전처럼 동작: 문장 → 확인 카드 → 저장
    await page.fill('#nl-input', '만리성에 오늘 9000원 사용했어'); await page.click('#btn-nl-parse'); await page.waitForTimeout(100);
    ok(await visible(page, '#btn-nl-save'), w + '켠 상태: 문장을 인식하면 확인 카드가 뜬다');
    // 다시 열어도 켜진 채
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
    ok(await visible(page, '#nl-input'), w + '다시 열어도 켜진 채다');
    // 확인 카드가 떠 있을 때 끄면: 칸·카드가 사라지고 적던 문장·대기 결과를 버린다
    await page.fill('#nl-input', '만리성에 오늘 9000원 사용했어'); await page.click('#btn-nl-parse'); await page.waitForTimeout(100);
    await page.click('#tabbar button[data-screen="screen-manage"]'); await page.waitForTimeout(100);
    await page.click('#btn-nl-toggle'); await page.waitForTimeout(100);
    ok(await page.evaluate(k => localStorage.getItem(k), NL) === null, w + '[끄기] → 보조 키를 지운다');
    await page.click('#tabbar button[data-screen="screen-home"]'); await page.waitForTimeout(100);
    ok(!(await visible(page, '#nl-input')) && !(await visible(page, '#btn-nl-save')), w + '끄면 홈의 입력 칸·확인 카드가 사라진다');
    ok(await page.evaluate(() => document.getElementById('nl-input').value === '' && document.getElementById('nl-confirm').innerHTML === ''), w + '끄면 적던 문장·확인 대기 결과를 버린다');
    ok((await storedRaw(page)) === before && (await homeTotal(page)) === '27,000원', w + '켰다 꺼도 장부·잔액은 그대로');
    await ctx.close();
  }
  // 백업 파일에는 들어가지 않고, 전체 초기화는 보조 키까지 지운다
  const ctx = await newCtx({ width: 390, height: 844 });
  const page = await openApp(ctx, data, { [NL]: '1' });
  ok(await visible(page, '#nl-input'), '보조 키가 "1"인 기기는 열자마자 입력 칸이 보인다');
  await page.click('#tabbar button[data-screen="screen-manage"]'); await page.waitForTimeout(100);
  const dl = await download(page, '#btn-backup');
  ok(!!dl && JSON.stringify(Object.keys(JSON.parse(dl.text)).sort()) === JSON.stringify(['settings', 'stores', 'transactions']) && JSON.stringify(JSON.parse(dl.text).settings) === JSON.stringify({ region: '서울 광진구' }), '백업 파일 형식은 예전 그대로(선택 기능 값은 들어가지 않는다)');
  ok(JSON.stringify(Object.keys(await stored(page)).sort()) === JSON.stringify(['settings', 'stores', 'transactions']) && JSON.stringify((await stored(page)).settings) === JSON.stringify({ region: '서울 광진구' }), '장부(원본 키) 형식도 그대로');
  // 다른 창에서 끄면 이 창도 따라간다(storage 이벤트)
  const page2 = await ctx.newPage(); await page2.goto(base, { waitUntil: 'domcontentloaded' }); await page2.waitForTimeout(150);
  await page2.click('#tabbar button[data-screen="screen-manage"]'); await page2.click('#btn-nl-toggle'); await page2.waitForTimeout(200);
  ok((await innerOf(page, '#btn-nl-toggle')).trim() === '켜기', '다른 창에서 끄면 이 창의 버튼도 [켜기]로 바뀐다');
  await page2.click('#btn-nl-toggle'); await page2.waitForTimeout(200); await page2.close();
  ok(await page.evaluate(k => localStorage.getItem(k), NL) === '1', '다시 켠 상태로 초기화 검사');
  await page.click('#btn-reset'); await page.waitForTimeout(100); await page.click('#ask-ok'); await page.waitForTimeout(100); await page.click('#ask-ok'); await page.waitForTimeout(200);
  const left = await page.evaluate(() => Object.keys(localStorage));
  ok(left.length === 0, '전체 초기화는 선택 기능 보조 키까지 지운다 — 남은 키: ' + left.join(','));
  ok(await page.evaluate(() => document.getElementById('nl-wrap').style.display === 'none'), '초기화 뒤에는 다시 꺼진 상태');
  await ctx.close();
});

await section('⑨ (베타) 꼬리표 · 관리 화면의 앱 정보(이름·버전·저작권)', async () => {
  const swText = readFileSync(ROOT + '/sw.js', 'utf8');
  const cacheN = (swText.match(/const CACHE = 'bapjangbu-staff-v(\d+)'/) || [])[1];
  const man = JSON.parse(readFileSync(ROOT + '/manifest.json', 'utf8'));
  const html = readFileSync(ROOT + '/index.html', 'utf8');
  for (const vp of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
    const w = '[' + vp.width + 'px] ';
    const ctx = await newCtx(vp);
    const page = await openApp(ctx);
    ok((await innerOf(page, '#screen-setup h1')).replace(/\s+/g, ' ').trim() === '밥장부 개인용 (베타)' || (await innerOf(page, '#screen-setup h1')).replace(/\s+/g, '') === '밥장부개인용(베타)', w + '처음 화면 제목에 (베타) — ' + await innerOf(page, '#screen-setup h1'));
    ok(await page.title() === '밥장부 개인용 (베타)', w + '탭 제목 "밥장부 개인용 (베타)" — ' + await page.title());
    await page.click('#btn-setup-done'); await page.waitForTimeout(120);
    const head = await page.evaluate(() => { const wm = document.querySelector('#appbar .wordmark'), tag = wm.querySelector('.brand-tag'), role = document.querySelector('#appbar .rolemark'); const a = wm.getBoundingClientRect(), r = role.getBoundingClientRect(), b = document.getElementById('appbar').getBoundingClientRect(); return { text: wm.textContent, tag: tag.textContent, oneLine: a.height < 40, noOverlap: a.right <= r.left + 1, inBar: r.right <= b.right, over: document.documentElement.scrollWidth > document.documentElement.clientWidth }; });
    ok(head.text === '밥장부(베타)' && head.tag === '(베타)', w + '머리글 "밥장부" 뒤에 (베타) — ' + head.text);
    ok(head.oneLine && head.noOverlap && head.inBar && !head.over, w + '머리글이 한 줄이고 [개인용] 표시와 겹치지 않는다 — ' + JSON.stringify(head));
    await page.click('#tabbar button[data-screen="screen-manage"]'); await page.waitForTimeout(100);
    const info = await innerOf(page, '#mgmt-appinfo');
    ok(/앱 이름: 밥장부 개인용 \(베타\)/.test(info), w + '앱 정보: 이름 — ' + info.replace(/\n+/g, ' / ').slice(0, 80));
    const ver = (info.match(/앱 버전: v(\S+)/) || [])[1] || '';
    ok(/^1\.0\.0-beta\.\d+$/.test(ver), w + '앱 정보: 버전 v' + ver);
    ok(!!cacheN && ver === '1.0.0-beta.' + cacheN, w + '버전의 숫자 = 서비스워커 캐시 숫자(v' + cacheN + ')');
    ok(/© 2026 밥장부 개인용 · 밥장부 운영자\. All rights reserved\./.test(info), w + '앱 정보: 저작권 줄');
    ok(/저장 위치: 이 폰/.test(info) && /행정안전부 지방행정 인허가데이터/.test(info) && /개인 운영/.test(info), w + '앱 정보: 저장 위치·데이터 출처·운영');
    const g = await page.evaluate(() => { const c = document.getElementById('mgmt-appinfo'); c.scrollIntoView({ block: 'end' }); const r = c.getBoundingClientRect(), last = [...document.querySelectorAll('#screen-manage > *')].pop(); return { over: document.documentElement.scrollWidth > document.documentElement.clientWidth, isLast: last === c, l: r.left, r: r.right, vw: document.documentElement.clientWidth }; });
    ok(!g.over && g.isLast && g.l >= 0 && g.r <= g.vw, w + '앱 정보 카드는 관리 화면 맨 아래·가로 넘침 없음 — ' + JSON.stringify(g));
    ok(await visible(page, '#mgmt-legal a[href$="terms.html"]'), w + '이용약관·개인정보처리방침 링크 줄은 그대로 있다');
    await ctx.close();
  }
  ok(man.name === '밥장부 개인용' && man.short_name === '밥장부 개인용' && !/베타/.test(JSON.stringify(man)), '홈 화면 아이콘 이름(manifest)에는 (베타)를 붙이지 않는다');
  ok(/<meta name="apple-mobile-web-app-title" content="밥장부 개인용">/.test(html), '아이폰 홈 화면 이름도 그대로');
  ok((html.match(/베타/g) || []).length === (html.match(/const BRAND_STAGE = '\(베타\)'|"\(베타\)"|\(베타\)/g) || []).length && /const BRAND_STAGE = '\(베타\)';/.test(html), '"(베타)" 글자는 상수와 주석에만(화면 문구에 손으로 치지 않는다)');
});

await section('⑩ 이용약관 — [시작하기]=동의 · 이미 쓰던 기기는 홈에서 한 번(약관 판 2026-12d)', async () => {
  const TK = KEY + '_terms';
  const html = readFileSync(ROOT + '/index.html', 'utf8');
  const ver = (html.match(/const TERMS_VER = '([^']+)'/) || [])[1] || '';
  ok(/^\d{4}-\d{2}[a-z]?$/.test(ver), '앱의 약관 판 — ' + ver);
  let mainVer = '';
  try { mainVer = JSON.parse(readFileSync('/Users/spacenulmaru/Prepaid_PWA/harness/service-stage.json', 'utf8')).termsVer; } catch (_) { /* 본체 리포가 없으면 건너뜀 */ }
  if (mainVer && !process.env.STAFF_ROOT) ok(ver === mainVer, '약관 판 = 본체 리포의 판(' + mainVer + ')');
  // 처음 쓰는 기기
  let ctx = await newCtx();
  let page = await openApp(ctx);
  const line = await innerOf(page, '#setup-terms');
  ok(/\[시작하기\]를 누르면 이용약관에 동의하게 돼요/.test(line) && /개인정보처리방침/.test(line), '처음 화면: [시작하기] 아래에 "누르면 이용약관에 동의하게 돼요"·방침 링크 — ' + line);
  const pos = await page.evaluate(() => { const b = document.getElementById('btn-setup-done').getBoundingClientRect(), l = document.getElementById('setup-terms').getBoundingClientRect(); const as = [...document.querySelectorAll('#setup-terms a')].map(a => ({ href: a.href, target: a.target, rel: a.rel, h: a.getBoundingClientRect().height })); return { below: l.top >= b.bottom, inView: l.bottom <= window.innerHeight, as }; });
  ok(pos.below && pos.inView, '약관 줄은 [시작하기] 바로 아래·첫 화면 안 — ' + JSON.stringify({ below: pos.below, inView: pos.inView }));
  ok(pos.as.length === 2 && pos.as[0].href === 'https://app.bapjangbu.com/docs/terms.html' && pos.as[1].href === 'https://app.bapjangbu.com/docs/privacy.html' && pos.as.every(a => a.target === '_blank' && /noopener/.test(a.rel)), '링크 둘: 이용약관·개인정보처리방침(새 탭)');
  ok(await page.evaluate(k => localStorage.getItem(k), TK) === null, '누르기 전에는 동의 기록이 없다');
  await page.click('#btn-setup-done'); await page.waitForTimeout(120);
  ok(await page.evaluate(k => localStorage.getItem(k), TK) === ver, '[시작하기] → 동의한 판을 기기에 적는다 — ' + await page.evaluate(k => localStorage.getItem(k), TK));
  ok(await page.evaluate(() => document.getElementById('home-terms').innerHTML) === '', '방금 동의한 기기의 홈에는 약관 줄이 없다');
  await ctx.close();
  // 이미 쓰던 기기(동의 기록 없음)
  ctx = await newCtx({ width: 360, height: 640 });
  const data = D([st('s0', '만리성')], [tx('t0', 's0', '충전', 27000, PAST)]);
  page = await openApp(ctx, data);
  const before = await storedRaw(page);
  ok(await visible(page, '#terms-banner') && /이용약관에 동의해 주세요/.test(await innerOf(page, '#home-terms')) && /동의하기 전에도 기록은 그대로 쓸 수 있어요/.test(await innerOf(page, '#home-terms')), '이미 쓰던 기기: 홈에 "이용약관에 동의해 주세요" 줄 — ' + (await innerOf(page, '#home-terms')).replace(/\n+/g, ' / '));
  ok(await page.evaluate(() => { const a = document.querySelector('#home-terms a'); return a && a.href === 'https://app.bapjangbu.com/docs/terms.html' && a.target === '_blank'; }), '[이용약관 보기] 링크(새 탭)');
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) && (await page.evaluate(() => document.getElementById('btn-terms-agree').getBoundingClientRect().height)) >= 40, '360px: 넘침 없음·버튼 높이 40px 이상');
  // 동의 전에도 쓸 수 있다(막지 않는다)
  await page.evaluate(() => document.querySelector('.store-card .bal-fix').click()); await page.waitForTimeout(100);
  ok(await page.evaluate(() => document.getElementById('modal-bal').classList.contains('show')), '동의 전에도 기록 기능을 쓸 수 있다(막지 않는다)');
  await page.click('#btn-bal-close');
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
  ok(await visible(page, '#terms-banner'), '동의하지 않고 다시 열면 줄이 또 보인다');
  await page.click('#btn-terms-agree'); await page.waitForTimeout(100);
  ok(await page.evaluate(k => localStorage.getItem(k), TK) === ver && await page.evaluate(() => document.getElementById('home-terms').innerHTML) === '', '[동의하고 계속] → 판을 적고 줄이 사라진다');
  ok(/감사합니다/.test(await toastText(page)) && (await storedRaw(page)) === before, '알림이 뜨고 장부(원본 키)는 한 글자도 바뀌지 않는다');
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
  ok(!(await visible(page, '#terms-banner')), '다시 열어도 묻지 않는다');
  // 예전 판에 동의한 기기 → "바뀌었어요"
  await page.evaluate(k => localStorage.setItem(k, '2026-12c'), TK);
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
  ok(/이용약관이 바뀌었어요/.test(await innerOf(page, '#home-terms')), '예전 판에 동의한 기기: "이용약관이 바뀌었어요"');
  await page.click('#btn-terms-agree'); await page.waitForTimeout(100);
  // 백업 파일에는 들어가지 않고, 전체 초기화는 지운다
  await page.evaluate(() => showScreen('screen-manage'));
  const dl = await download(page, '#btn-backup');
  ok(!!dl && JSON.stringify(Object.keys(JSON.parse(dl.text)).sort()) === JSON.stringify(['settings', 'stores', 'transactions']), '백업 파일 형식은 그대로(동의 기록은 들어가지 않는다)');
  await page.click('#btn-reset'); await page.waitForTimeout(100); await page.click('#ask-ok'); await page.waitForTimeout(100); await page.click('#ask-ok'); await page.waitForTimeout(200);
  ok((await page.evaluate(() => Object.keys(localStorage))).length === 0, '전체 초기화는 동의 기록도 지운다');
  await ctx.close();
});

ok(dialogs === 0, '기기 기본 팝업(confirm/prompt/alert)은 한 번도 뜨지 않는다');
ok(pageErrors.length === 0, '페이지 예외 없음' + (pageErrors.length ? ' — ' + pageErrors.slice(0, 3).join(' | ') : ''));

await browser.close();
srv.close();
console.log(`\n결과: ${pass} 통과, ${fail} 실패`);
if (fails.length) console.log('실패 목록:\n - ' + fails.join('\n - '));
process.exit(fail ? 1 : 0);
