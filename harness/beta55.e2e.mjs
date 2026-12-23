// 실행: node harness/beta55.e2e.mjs            (이 리포의 index.html·sw.js)
//       STAFF_ROOT=<폴더> node harness/beta55.e2e.mjs   (다른 사본 — 수정 전 코드에서 실패하는지 확인용)
//   Playwright는 이 리포에 없다 — 본체 리포(Prepaid_PWA)의 node_modules를 그대로 쓴다.
// beta.55 직원용 앱 감사 수정(F-1~F-18) 검증. 외부 요청은 전부 끊고 중계 서버·zipmap은 목으로 대신한다.
import { chromium } from '/Users/spacenulmaru/Prepaid_PWA/node_modules/playwright/index.mjs';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.STAFF_ROOT ? resolve(process.env.STAFF_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srv = http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  const file = p === '/' ? '/index.html' : p;
  try {
    const body = readFileSync(ROOT + file);
    res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8' });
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

// 날짜 도우미(브라우저와 같은 시스템 시간대)
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayOff = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const TODAY = ymd(dayOff(0));

const st = (id, name, dong = '', extra = {}) => ({ id, name, dong, source: '자유입력', createdAt: TODAY, ...extra });
const tx = (id, storeId, type, amount, date = TODAY, memo = '') => ({ id, storeId, type, amount, date, memo, inputMethod: '버튼' });
const D = (stores, transactions, region = '서울 광진구') => ({ settings: { region }, stores, transactions });

// ---- 목 서버 ----
const mock = {
  restaurants: () => ({ status: 200, body: [] }),   // (url) => {status, body}
  registered: [],
  zipmap: { '광진구': { '구의동': ['05011', '05012', '05013', '05014', '05015', '05016'] } },
  calls: [],
};
const browser = await chromium.launch();
async function newCtx(initScript) {
  const ctx = await browser.newContext({ acceptDownloads: true });
  await ctx.route(u => !/^http:\/\/127\.0\.0\.1[:/]/.test(String(u)), route => route.abort());
  await ctx.route('**/zipmap/index.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ v: 1, sido: [{ name: '서울특별시', slug: 'seoul', sigungu: Object.keys(mock.zipmap) }] }) }));
  await ctx.route('**/zipmap/seoul.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(mock.zipmap) }));
  await ctx.route('**/api/registered-list**', r => { mock.calls.push({ kind: 'reg', url: r.request().url() }); r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ restaurants: mock.registered }) }); });
  await ctx.route('**/api/restaurants**', r => {
    const u = new URL(r.request().url());
    mock.calls.push({ kind: 'rest', q: u.searchParams.get('q') || '', zip: u.searchParams.get('zip') || '', region: u.searchParams.get('region') || '' });
    const out = mock.restaurants(u);
    r.fulfill({ status: out.status, contentType: 'application/json', headers: cors, body: JSON.stringify(out.body) });
  });
  if (initScript) await ctx.addInitScript(initScript);
  return ctx;
}
const pageErrors = [];
let dialogs = 0;
async function openApp(ctx, data) {
  const page = await ctx.newPage();
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('dialog', d => { dialogs++; d.dismiss().catch(() => {}); });   // 기기 기본 팝업은 0회여야 한다
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  // 문장으로 입력은 선택 기능(기본 끔)이 됐다 — 이 하니스는 문장 입력을 검사하므로 켠 기기로 연다(기본 끔은 personal.e2e가 본다)
  await page.evaluate(([k, v]) => { localStorage.setItem(k + '_nl', '1'); if (v !== null) localStorage.setItem(k, v); },
    [KEY, data === undefined ? null : (typeof data === 'string' ? data : JSON.stringify(data))]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(150);
  return page;
}
const stored = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const toastText = page => page.evaluate(() => document.getElementById('toast').textContent);
const visible = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return !!(e && e.offsetParent !== null && e.getBoundingClientRect().height > 0); }, sel);
async function section(name, fn) {
  console.log('\n── ' + name);
  try { await fn(); } catch (e) { ok(false, name + ' — 예외: ' + String(e.message || e).split('\n')[0]); }
}

/* ================= F-1 금액 해석 (표 45문장) ================= */
await section('F-1 parseNL 금액 표', async () => {
  const ctx = await newCtx();
  const stores = ['강경불고기', '만리성', '7번가피자', '만원의행복', '오늘의밥상', '삼백집'].map((n, i) => st('s' + i, n));
  const page = await openApp(ctx, D(stores, [tx('t0', 's1', '충전', 50000)]));
  const T = [
    ['강경불고기에 오늘 12000원 사용했어', 12000, '강경불고기'],
    ['만리성에 27000원 충전', 27000, '만리성'],
    ['강경불고기 12,000원', 12000, '강경불고기'],
    ['강경불고기에 이만원 썼어', 20000, '강경불고기'],
    ['강경불고기에 만원 사용', 10000, '강경불고기'],
    ['강경불고기에 만오천원', 15000, '강경불고기'],
    ['강경불고기에 삼만 오천원 충전', 35000, '강경불고기'],
    ['강경불고기 구천원', 9000, '강경불고기'],
    ['강경불고기에 1만2000원', 12000, '강경불고기'],
    ['강경불고기에 1만 2천원', 12000, '강경불고기'],
    ['강경불고기에 1.5만원 충전', 15000, '강경불고기'],
    ['강경불고기에 9천원', 9000, '강경불고기'],
    ['강경불고기 2만원', 20000, '강경불고기'],
    ['강경불고기 3만', 30000, '강경불고기'],
    ['강경불고기 8000', 8000, '강경불고기'],
    ['강경불고기 천오백원', 1500, '강경불고기'],
    ['강경불고기에 십만원 충전', 100000, '강경불고기'],
    ['강경불고기에 오만원 충전했어', 50000, '강경불고기'],
    ['강경불고기 이만 오천원', 25000, '강경불고기'],
    ['강경불고기에 2만 5천 원', 25000, '강경불고기'],
    ['강경불고기 1만2천5백원', 12500, '강경불고기'],
    ['강경불고기 칠천 원', 7000, '강경불고기'],
    ['강경불고기에서 만원어치 먹었어', 10000, '강경불고기'],
    ['만원의행복에 9000원 사용', 9000, '만원의행복'],
    ['7번가피자에 12000원', 12000, '7번가피자'],
    ['만리성 만원', 10000, '만리성'],
    ['삼백집에 팔천원', 8000, '삼백집'],
    ['강경불고기에 2명이서 18000원', null, '강경불고기'],
    ['강경불고기 12000원 만원', null, '강경불고기'],
    ['강경불고기', null, '강경불고기'],
    ['강경불고기에 9.5원', null, '강경불고기'],
    ['강경불고기 1만2000원 사용', 12000, '강경불고기'],
    ['강경 불고기에 12000원', 12000, '강경불고기'],
    ['강경불고기에 육천원', 6000, '강경불고기'],
    ['강경불고기에 사천오백원 사용', 4500, '강경불고기'],
    ['강경불고기 3일 전 만원', 10000, '강경불고기'],
    ['강경불고기 11월 3일 12000원', 12000, '강경불고기'],
    ['강경불고기 2026-11-01 9000원', 9000, '강경불고기'],
    ['강경불고기 11/3 9000원', 9000, '강경불고기'],
    ['만리성에 27,000원 충전했어', 27000, '만리성'],
    ['강경불고기에 백만원 충전', 1000000, '강경불고기'],
    ['오늘의밥상에 만원', 10000, '오늘의밥상'],
    ['강경불고기 이천오백원', 2500, '강경불고기'],
    ['강경불고기 5000원 사용했어', 5000, '강경불고기'],
    ['강경불고기 만 원', 10000, '강경불고기'],
  ];
  const got = await page.evaluate(rows => rows.map(([t]) => { const r = parseNL(t); return r ? { amount: r.amount || null, store: r.store ? r.store.name : null, type: r.type } : null; }), T);
  let rowFail = 0;
  T.forEach(([t, amt, store], i) => {
    const g = got[i] || {};
    const good = (g.amount ?? null) === amt && g.store === store;
    if (!good) rowFail++;
    ok(good, `「${t}」 → 금액 ${amt === null ? '없음(모호)' : amt.toLocaleString()} · ${store}` + (good ? '' : ` (실제: ${g.amount} · ${g.store})`));
  });
  console.log(`   표 ${T.length}문장 중 ${T.length - rowFail} 통과`);
  ok(got[1] && got[1].type === '충전' && got[0].type === '사용', '유형(충전/사용) 인식 유지');
  await ctx.close();
});

/* ================= F-9 날짜 해석 ================= */
await section('F-9 날짜', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '강경불고기')], [tx('t0', 's0', '충전', 90000)]));
  const past5 = dayOff(-5), past10 = dayOff(-10), fut5 = dayOff(5);
  const md10 = (past10.getMonth() + 1) + '/' + past10.getDate();
  const T = [
    ['강경불고기 어제 9000원', ymd(dayOff(-1)), ''],
    ['강경불고기 그저께 9000원', ymd(dayOff(-2)), ''],
    ['강경불고기 그제 9000원', ymd(dayOff(-2)), ''],
    ['강경불고기 3일 전 9000원', ymd(dayOff(-3)), ''],
    ['강경불고기 7일전 9000원', ymd(dayOff(-7)), ''],
    ['강경불고기 이틀 전 9000원', ymd(dayOff(-2)), ''],
    ['강경불고기 사흘 전 9000원', ymd(dayOff(-3)), ''],
    ['강경불고기 ' + md10 + ' 9000원', ymd(past10), ''],
    ['강경불고기 ' + ymd(past5) + ' 9000원', ymd(past5), ''],
    ['강경불고기 2월 30일 9000원', TODAY, 'invalid'],
    ['강경불고기 2026-02-30 9000원', TODAY, 'invalid'],
    ['강경불고기 13/5 9000원', TODAY, 'invalid'],
    ['강경불고기 ' + ymd(fut5) + ' 9000원', TODAY, 'future'],
    ['강경불고기 지난주 9000원', TODAY, 'unknown'],
    ['강경불고기 월요일에 9000원', TODAY, 'unknown'],
  ];
  const got = await page.evaluate(rows => rows.map(([t]) => { const r = parseNL(t); return r ? { date: r.date, warn: r.dateWarn || '', amount: r.amount } : null; }), T);
  T.forEach(([t, d, w], i) => {
    const g = got[i] || {};
    ok(g.date === d && (g.warn || '') === w && g.amount === 9000, `「${t}」 → ${d}${w ? ' + 안내(' + w + ')' : ''}` + (g.date === d && (g.warn || '') === w ? '' : ` (실제: ${g.date} ${g.warn}, 금액 ${g.amount})`));
  });
  // 확인 카드에 안내가 보이고, 저장해도 달력에 없는 날짜가 들어가지 않는다
  await page.fill('#nl-input', '강경불고기 2월 30일 9000원 사용');
  await page.click('#btn-nl-parse');
  const card = await page.evaluate(() => document.getElementById('nl-confirm').innerText);
  ok(/날짜 인식 못 함/.test(card) && /오늘.*기록/.test(card), '확인 카드에 "날짜 인식 못 함, 오늘로 기록" 안내가 보인다');
  await page.click('#btn-nl-save').catch(() => {});
  const s1 = await stored(page);
  const nlTx = s1.transactions.find(t => t.inputMethod === '자연어');
  ok(nlTx && nlTx.date === TODAY, '달력에 없는 날짜는 저장되지 않고 오늘로 기록된다');
  await page.fill('#nl-input', '강경불고기 지난주 9000원');
  await page.click('#btn-nl-parse');
  ok(/날짜 인식 못 함/.test(await page.evaluate(() => document.getElementById('nl-confirm').innerText)), '모르는 날짜 말(지난주)도 안내가 보인다');
  await ctx.close();
});

/* ================= F-2 금액 상한 ================= */
await section('F-2 1억 원 상한', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '강경불고기')], [tx('t0', 's0', '충전', 50000), tx('t1', 's0', '사용', 9000)]));
  // 수정 모달
  await page.evaluate(() => openTxModal('t0'));
  await page.fill('#tx-edit-amount', '200000000');
  await page.click('#btn-tx-save');
  await page.waitForTimeout(150);
  const s = await stored(page);
  ok(s.transactions.find(t => t.id === 't0').amount === 50000, '수정 모달: 1억 원 초과는 저장되지 않는다');
  ok(/1억/.test(await toastText(page)), '수정 모달: 1억 원 상한 안내가 뜬다');
  ok(await page.evaluate(() => db.transactions.find(t => t.id === 't0').amount === 50000), '수정 모달: 화면 상태도 바뀌지 않는다');
  await page.evaluate(() => document.getElementById('modal-tx').classList.remove('show'));
  // 문장 입력
  await page.fill('#nl-input', '강경불고기에 200000000원 충전');
  await page.click('#btn-nl-parse');
  const card = await page.evaluate(() => document.getElementById('nl-confirm').innerText);
  ok(/1억/.test(card) && !(await page.$('#btn-nl-save')), '문장 입력: 1억 원 초과는 안내만 하고 [저장]을 두지 않는다');
  await ctx.close();
});

/* ================= F-3 저장 실패 · 읽지 못한 원본 보관 ================= */
await section('F-3 저장 실패', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '강경불고기')], [tx('t0', 's0', '충전', 50000)]));
  const before = await page.evaluate(k => localStorage.getItem(k), KEY);
  await page.evaluate(k => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (kk, v) { if (kk === k) throw new DOMException('full', 'QuotaExceededError'); return orig.call(this, kk, v); };
  }, KEY);
  await page.evaluate(() => { inputState.storeId = 's0'; inputState.type = '사용'; inputState.amount = ''; showScreen('screen-input'); });
  await page.click('.keypad button[data-k="9"]'); await page.click('.keypad button[data-k="00"]'); await page.click('.keypad button[data-k="0"]');
  let threw = false;
  await page.click('#btn-save-tx').catch(() => { threw = true; });
  await page.waitForTimeout(150);
  const t = await toastText(page);
  ok(!/완료/.test(t), '저장 실패 시 "완료"라고 말하지 않는다 — 토스트: ' + t);
  ok(await visible(page, '#banner-save-fail'), '저장 실패 안내 띠가 화면에 남는다');
  ok(await page.evaluate(() => db.transactions.length) === 1, '저장 실패 시 화면(메모리) 기록도 되돌린다');
  ok(await page.evaluate(k => localStorage.getItem(k), KEY) === before, '저장소 원본은 그대로');
  ok(await page.evaluate(() => document.querySelector('.screen.active').id) === 'screen-input', '입력 화면에 그대로 남아 다시 시도할 수 있다');
  await ctx.close();
});
await section('F-3 읽지 못한 원본 보관', async () => {
  const ctx = await newCtx();
  const broken = '{"settings":{"region":"서울 광진구"},"stores":[{"id":"s0","name":"강경불고기"';
  const page = await openApp(ctx, broken);
  const rescue = await page.evaluate(k => localStorage.getItem(k + '_rescue'), KEY);
  ok(rescue === broken, '깨진 원본을 rescue 키에 그대로 복사한다');
  ok(await visible(page, '#banner-rescue'), '읽지 못했다는 안내 띠가 보인다(조용히 빈 장부로 시작하지 않음)');
  ok(await page.evaluate(k => localStorage.getItem(k), KEY) === broken, '아무것도 저장하기 전에는 원본 키도 그대로');
  // 일부 기록이 형식에 안 맞음(1억 초과 금액) → 버린 건수 안내 + 원본 보관
  const ctx2 = await newCtx();
  const data = D([st('s0', '강경불고기')], [tx('t0', 's0', '충전', 50000), tx('t1', 's0', '충전', 300000000)]);
  const p2 = await openApp(ctx2, data);
  const r2 = await p2.evaluate(k => localStorage.getItem(k + '_rescue'), KEY);
  ok(r2 && JSON.parse(r2).transactions.length === 2, '일부를 읽지 못하면 원본 전체를 보관한다');
  ok(/1건/.test(await p2.evaluate(() => (document.getElementById('banner-rescue') || {}).innerText || '')), '읽지 못한 건수(1건)를 알려 준다');
  // 다시 열어도 같은 원본이면 한 번만(덮어쓰기 없음)
  await p2.reload({ waitUntil: 'domcontentloaded' });
  ok(!!r2 && (await p2.evaluate(k => localStorage.getItem(k + '_rescue'), KEY)) === r2, '같은 원본은 한 번만 보관(다시 열어도 그대로)');
  await ctx.close(); await ctx2.close();
});

/* ================= F-4 마이너스 잔액 확인창 ================= */
await section('F-4 마이너스 잔액', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '강경불고기'), st('s1', '만리성')],
    [tx('t0', 's0', '충전', 10000), tx('t1', 's0', '사용', 8000), tx('t2', 's1', '사용', 3000, TODAY, '예전기록')]));
  await page.evaluate(() => openTxModal('t0'));
  await page.fill('#tx-edit-amount', '5000');
  await page.click('#btn-tx-save');
  await page.waitForTimeout(150);
  const askTxt = await page.evaluate(() => document.getElementById('modal-ask').classList.contains('show') ? document.getElementById('modal-ask').innerText : '');
  ok(/-3,000원/.test(askTxt) && /10,000원|2,000원/.test(askTxt), '충전액을 줄여 마이너스가 되면 결과 잔액을 앱 안 창으로 보여준다');
  await page.click('#ask-cancel');
  ok((await stored(page)).transactions.find(t => t.id === 't0').amount === 10000, '[취소]하면 바뀌지 않는다');
  await page.click('#btn-tx-save');
  await page.waitForTimeout(100);
  await page.click('#ask-ok');
  await page.waitForTimeout(100);
  ok((await stored(page)).transactions.find(t => t.id === 't0').amount === 5000, '[그래도 고치기]면 저장된다(막지는 않는다)');
  // 삭제로 마이너스
  await page.evaluate(() => openTxModal('t0'));
  await page.click('#btn-tx-delete');
  await page.waitForTimeout(100);
  ok(/마이너스/.test(await page.evaluate(() => document.getElementById('ask-body').innerText)), '충전 기록 삭제로 마이너스가 되면 삭제 창에 알린다');
  await page.click('#ask-cancel');
  await page.evaluate(() => document.getElementById('modal-tx').classList.remove('show'));
  // 이미 마이너스였던 가게(만리성 -3000): 메모만 고치면 묻지 않고 저장
  await page.evaluate(() => openTxModal('t2'));
  await page.fill('#tx-edit-memo', '메모만 고침');
  await page.click('#btn-tx-save');
  await page.waitForTimeout(150);
  const shown = await page.evaluate(() => document.getElementById('modal-ask').classList.contains('show'));
  ok(!shown && (await stored(page)).transactions.find(t => t.id === 't2').memo === '메모만 고침', '이미 마이너스였던 기록은 막지 않는다(메모 수정은 바로 저장)');
  ok(dialogs === 0, '기기 기본 팝업(confirm/prompt)은 한 번도 뜨지 않는다');
  await ctx.close();
});

/* ================= F-5 지역(시·도 유지) ================= */
await section('F-5 지역', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx);
  await page.selectOption('#setup-region', '서울 중구');
  await page.click('#btn-setup-done');
  await page.waitForTimeout(150);
  const s = await stored(page);
  ok(s && s.settings.region === '서울 중구', '처음 설정에서 "서울 중구"를 시·도째 저장한다 — 저장값: ' + (s && s.settings.region));
  ok(JSON.stringify(await page.evaluate(() => resolveSidoSigungu())) === JSON.stringify({ sido: '서울특별시', sigungu: '중구' }), '"서울 중구"는 서울특별시 중구로 확정된다');
  ok(await page.evaluate(() => regionGu()) === '중구', 'regionGu()는 마지막 구 이름을 돌려준다');
  // 실시간 검색 주소 필터: 대구 중구는 빠진다
  mock.restaurants = u => ({ status: 200, body: u.searchParams.get('q') ? [
    { restaurant_id: 'A1', name: '중앙국밥', address: '서울특별시 중구 을지로 1 (을지로동)' },
    { restaurant_id: 'B1', name: '중앙국밥 대구점', address: '대구광역시 중구 동성로 1 (동성로동)' }] : [] });
  await page.evaluate(() => openStoreModal());
  await page.fill('#store-search', '중앙국밥');
  await page.waitForFunction(() => document.querySelectorAll('#store-search-result .sr-item').length > 0, null, { timeout: 5000 }).catch(() => {});
  const names = await page.$$eval('#store-search-result .sr-item b', els => els.map(e => e.textContent));
  ok(names.includes('중앙국밥') && !names.includes('중앙국밥 대구점'), '서울 중구 설정이면 다른 도시 중구 가게는 섞이지 않는다');
  ok(mock.calls.some(c => c.kind === 'reg' && c.url.includes(encodeURIComponent('서울특별시')) && c.url.includes('sigungu=' + encodeURIComponent('중구'))), '우리 지역 목록을 서울특별시 중구로 조회한다');
  mock.restaurants = () => ({ status: 200, body: [] });
  // 예전 저장값 "광진구"(구 이름만) — 그대로 동작
  const ctx2 = await newCtx();
  const p2 = await openApp(ctx2, D([], [], '광진구'));
  ok(JSON.stringify(await p2.evaluate(() => resolveSidoSigungu())) === JSON.stringify({ sido: '서울특별시', sigungu: '광진구' }), '예전 저장값 "광진구"도 서울 광진구로 동작한다');
  const all = await p2.evaluate(() => SEOUL_GUS.filter(g => !AMBIGUOUS_GUS.includes(g)).every(g => { db.settings.region = '서울 ' + g; const a = resolveSidoSigungu(); db.settings.region = g; const b = resolveSidoSigungu(); return a && a.sigungu === g && b && b.sigungu === g && regionGu() === g; }));
  ok(all, '서울 25개 구 모두 "서울 ○○구"·"○○구" 두 형태가 같은 지역으로 해석된다');
  // 예전 저장값 "중구" — 다시 고르라는 안내
  const ctx3 = await newCtx();
  const p3 = await openApp(ctx3, D([], [], '중구'));
  await p3.evaluate(() => showScreen('screen-manage'));
  ok(await visible(p3, '#region-ambiguous'), '예전 저장값 "중구"면 관리 화면에 다시 고르라는 안내가 뜬다');
  await p3.click('#region-ambiguous button');
  ok(await p3.evaluate(() => document.getElementById('modal-region').classList.contains('show')) && /여러 도시/.test(await p3.evaluate(() => document.getElementById('region-guide').innerText)), '[지역 다시 고르기]는 앱 안 선택창을 연다');
  await p3.selectOption('#region-select', '서울 중구');
  await p3.click('#btn-region-save');
  ok((await stored(p3)).settings.region === '서울 중구', '선택창에서 "서울 중구"로 바꿀 수 있다');
  ok(dialogs === 0, '지역 변경에 기기 기본 팝업(prompt)을 쓰지 않는다');
  await ctx.close(); await ctx2.close(); await ctx3.close();
});

/* ================= F-6 동네 순회 429·실패 구역 ================= */
await section('F-6 동네 순회 실패 구역', async () => {
  const seen = {};
  let z16ok = false;
  mock.restaurants = u => {
    const zip = u.searchParams.get('zip') || '', q = u.searchParams.get('q') || '';
    if (!zip) return { status: 200, body: [] };
    seen[zip] = (seen[zip] || 0) + 1;
    if (zip === '05013' && seen[zip] === 1) return { status: 429, body: { error: 'rate_limited' } };
    if (zip === '05016' && !z16ok) return { status: 500, body: { error: 'upstream' } };
    let rows = zip === '05013' ? [{ restaurant_id: 'Z13', name: '도쿄분식 구의점', address: '서울특별시 광진구 구의동 12-3' }]
      : zip === '05016' ? [{ restaurant_id: 'Z16', name: '늦게찾은집', address: '서울특별시 광진구 구의동 99' }] : [];
    if (q) rows = rows.filter(r => r.name.includes(q));
    return { status: 200, body: rows };
  };
  const ctx = await newCtx(() => { window.__zipScanWaitSec = [1]; window.__zipScanRetryMs = 30; });
  const page = await openApp(ctx, D([], []));
  await page.evaluate(() => openStoreModal());
  await page.waitForTimeout(300);
  await page.fill('#store-search', '구의동');
  await page.waitForTimeout(500);
  await page.click('.sr-quick-add');
  await page.waitForFunction(() => /다시 찾기|살펴봤/.test(document.getElementById('store-search-result').innerText), null, { timeout: 15000 }).catch(() => {});
  const txt = await page.evaluate(() => document.getElementById('store-search-result').innerText);
  ok(/도쿄분식 구의점/.test(txt), '429를 받은 구역은 잠깐 쉬었다 다시 물어 가게를 찾는다');
  ok(seen['05016'] === 3, '계속 실패하는 구역은 3번까지만 묻는다 — 실제 ' + seen['05016']);
  ok(/1개 구역은 서버가 바빠 확인하지 못했어요/.test(txt), '끝내 실패한 구역 수를 정직하게 알린다');
  ok(!/전체를 살펴봤지만/.test(txt), '실패 구역이 있으면 "전체를 살펴봤지만"이라고 하지 않는다');
  // [다시 찾기]는 그 구역만
  z16ok = true;
  const before = mock.calls.length;
  await page.click('#store-search-result .sr-scan-btn');
  await page.waitForFunction(() => /늦게찾은집/.test(document.getElementById('store-search-result').innerText), null, { timeout: 8000 }).catch(() => {});
  const again = mock.calls.slice(before).filter(c => c.kind === 'rest');
  ok(again.length === 1 && again[0].zip === '05016', '[다시 찾기]는 확인 못 한 구역만 다시 묻는다 — ' + again.map(c => c.zip).join(','));
  ok(/늦게찾은집/.test(await page.evaluate(() => document.getElementById('store-search-result').innerText)), '다시 찾기로 그 구역의 가게가 나온다');
  // 이름+동네, 결과 0 + 실패 구역 → "전체를 살펴봤지만" 금지
  z16ok = false; for (const k of Object.keys(seen)) delete seen[k];
  await page.fill('#store-search', '구의동 없는집');
  await page.waitForTimeout(600);
  await page.click('.sr-quick-add');
  await page.waitForFunction(() => /확인하지 못했어요|살펴봤지만/.test(document.getElementById('store-search-result').innerText), null, { timeout: 15000 }).catch(() => {});
  const t2 = await page.evaluate(() => document.getElementById('store-search-result').innerText);
  ok(/확인하지 못했어요/.test(t2) && !/전체를 살펴봤지만/.test(t2), '못 찾고 실패 구역이 남으면 "확인하지 못했어요"라고만 말한다');
  mock.restaurants = () => ({ status: 200, body: [] });
  await ctx.close();
});

/* ================= F-7 동네 판정 ================= */
await section('F-7 동네 판정', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([], []));
  await page.evaluate(() => openStoreModal());
  await page.waitForTimeout(300);
  for (const w of ['냉면', '본가', '오리']) {
    await page.fill('#store-search', w);
    await page.waitForTimeout(700);
    const t = await page.evaluate(() => document.getElementById('store-search-result').innerText);
    ok(/이 이름으로 바로 등록/.test(t) && !/동네 전체에서/.test(t), `「${w}」는 동네 검색으로 빠지지 않고 [이 이름으로 바로 등록]을 유지한다`);
  }
  await page.fill('#store-search', '구의동');
  await page.waitForTimeout(500);
  ok(/『구의동』 동네 전체에서/.test(await page.evaluate(() => document.getElementById('store-search-result').innerText)), '동네 자료에 있는 「구의동」은 동네 검색 버튼을 띄운다');
  await ctx.close();
});

/* ================= F-8 날짜 칸 ================= */
await section('F-8 입력 날짜', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '강경불고기')], [tx('t0', 's0', '충전', 50000)]));
  await page.evaluate(() => { inputState.storeId = 's0'; showScreen('screen-input'); });
  ok(await page.getAttribute('#input-date', 'max') === TODAY, '날짜 칸에 앞으로 올 날은 고를 수 없다(max=오늘)');
  await page.fill('#input-date', ymd(dayOff(-4)));
  await page.click('#btn-input-back');
  await page.evaluate(() => { inputState.storeId = 's0'; showScreen('screen-input'); });
  ok(await page.inputValue('#input-date') === TODAY, '입력 화면에 다시 들어오면 날짜가 오늘로 돌아온다');
  // 미래 날짜를 억지로 넣어도 저장 거부
  await page.evaluate(d => { document.getElementById('input-date').value = d; }, ymd(dayOff(3)));
  await page.click('.keypad button[data-k="9"]'); await page.click('.keypad button[data-k="00"]'); await page.click('.keypad button[data-k="0"]');
  await page.click('#btn-save-tx');
  ok((await stored(page)).transactions.length === 1, '앞으로 올 날짜는 저장되지 않는다');
  await ctx.close();
});

/* ================= F-10 다른 탭 ================= */
await section('F-10 다른 탭', async () => {
  const ctx = await newCtx();
  const a = await openApp(ctx, D([st('s0', '강경불고기')], [tx('t0', 's0', '충전', 50000)]));
  const b = await ctx.newPage();
  b.on('pageerror', e => pageErrors.push(String(e)));
  await b.goto(base, { waitUntil: 'domcontentloaded' });
  await b.evaluate(() => { inputState.storeId = 's0'; inputState.type = '사용'; inputState.amount = '9000'; showScreen('screen-input'); inputState.amount = '9000'; });
  await b.click('#btn-save-tx');
  await a.waitForTimeout(400);
  ok(await a.evaluate(() => db.transactions.length) === 2, '다른 탭에서 저장하면 이 탭도 장부를 다시 읽는다');
  ok(/41,000원/.test(await a.evaluate(() => document.getElementById('home-total').textContent)), '다시 읽은 뒤 홈 합계가 갱신된다');
  // 이 탭에서 저장해도 다른 탭 기록을 덮지 않는다
  await a.evaluate(() => { inputState.storeId = 's0'; inputState.type = '충전'; inputState.amount = ''; showScreen('screen-input'); inputState.amount = '18000'; });
  await a.click('#btn-save-tx');
  ok((await stored(a)).transactions.length === 3, '이어서 저장해도 다른 탭의 기록이 사라지지 않는다');
  await ctx.close();
});

/* ================= F-11·F-13·F-14 문구·예시·중복 ================= */
await section('F-11 개인 기록 고지·배지', async () => {
  mock.registered = [{ restaurant_id: 'R1', restaurant_name: '정든밥집', district: '서울특별시 광진구' }];
  mock.restaurants = u => ({ status: 200, body: u.searchParams.get('zip') === '05021' ? [{ restaurant_id: 'R1', name: '정든밥집 본점', address: '서울특별시 광진구 능동로 1 (화양동)' }] : [] });
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '정든밥집', '', { source: '검색', restaurantId: 'R1' })], []));
  // beta.61: 문구를 두 줄 핵심 안내(PERSONAL_NOTE)로 바꾸고 홈 맨 위로 옮겼다 — 자세한 검사는 personal.e2e.mjs
  ok(/공식 잔액은 음식점 태블릿이 기준이에요/.test(await page.evaluate(() => document.getElementById('screen-home').innerText)), '홈에 "개인 기록·공식 잔액은 음식점 태블릿" 안내가 보인다');
  await page.evaluate(() => openStoreModal());
  await page.waitForTimeout(300);
  await page.fill('#store-search', '05021');
  await page.waitForFunction(() => document.querySelectorAll('#store-search-result .sr-item').length > 0, null, { timeout: 5000 }).catch(() => {});
  const badge = await page.evaluate(() => (document.querySelector('#store-search-result .sr-bapjang') || {}).textContent || '');
  ok(badge && !/받음/.test(badge), '「밥장부 받음」(연동처럼 읽힘) 배지 문구를 바꿨다 — ' + badge);
  ok(await page.evaluate(() => /등록됨/.test(document.querySelector('#store-search-result .sr-item').innerText)), 'F-14: 이름이 달라도 관리번호가 같으면 이미 등록된 가게로 본다');
  mock.registered = []; mock.restaurants = () => ({ status: 200, body: [] });
  await ctx.close();
});
await section('F-13 예시 목록', async () => {
  mock.restaurants = () => ({ status: 500, body: { error: 'x' } });
  const ctx = await newCtx();
  const page = await openApp(ctx, D([], [], '서울 강남구'));
  await page.evaluate(() => openStoreModal());
  await page.fill('#store-search', '불고기');
  await page.waitForTimeout(900);
  const t = await page.evaluate(() => document.getElementById('store-search-result').innerText);
  ok(!/강경불고기/.test(t), '광진구가 아니면 광진구 예시 가게를 섞지 않는다');
  const ctx2 = await newCtx();
  const p2 = await openApp(ctx2, D([], [], '서울 광진구'));
  await p2.evaluate(() => openStoreModal());
  await p2.fill('#store-search', '불고기');
  await p2.waitForTimeout(900);
  const t2 = await p2.evaluate(() => document.getElementById('store-search-result').innerText);
  // beta.61: 내장 예시 목록(SAMPLE_STORES)을 없앴다 — 광진구에서도 예시 가게를 섞지 않는다
  ok(!/강경불고기/.test(t2) && !/예시/.test(t2), '광진구에서도 예시 가게를 섞지 않는다(예시 목록 제거, beta.61)');
  mock.restaurants = () => ({ status: 200, body: [] });
  await ctx.close(); await ctx2.close();
});
await section('F-14 같은 상호 다른 지점', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '스타벅스', '구의동')], []));
  await page.evaluate(() => openStoreModal());
  await page.fill('#store-free-name', '스타벅스');
  await page.fill('#store-free-dong', '화양동');
  await page.click('#btn-store-free-add');
  ok((await stored(page)).stores.length === 2, '같은 상호라도 동이 다르면 따로 등록할 수 있다');
  await page.evaluate(() => openStoreModal());
  await page.fill('#store-free-name', '스타벅스');
  await page.fill('#store-free-dong', '화양동');
  await page.click('#btn-store-free-add');
  ok((await stored(page)).stores.length === 2, '이름·동이 같으면 중복 등록을 막는다');
  await ctx.close();
});

/* ================= F-15 확인 대기 결과 재검증 ================= */
await section('F-15 확인 대기 재검증', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '강경불고기')], [tx('t0', 's0', '충전', 50000)]));
  await page.fill('#nl-input', '강경불고기에 9000원 사용');
  await page.click('#btn-nl-parse');
  await page.click('#tabbar button[data-screen="screen-manage"]');
  await page.click('#tabbar button[data-screen="screen-home"]');
  ok(await page.evaluate(() => document.getElementById('nl-confirm').innerHTML === ''), '다른 탭으로 갔다 오면 확인 대기 결과는 버려진다');
  await page.click('#btn-nl-parse');
  await page.evaluate(() => { db.stores = []; });            // 다른 경로로 가게가 지워진 상황
  await page.click('#btn-nl-save').catch(() => {});
  await page.waitForTimeout(100);
  ok(await page.evaluate(() => db.transactions.length) === 1, '확인 카드 뒤 가게가 지워졌으면 저장하지 않는다(고아 기록 없음)');
  await ctx.close();
});

/* ================= F-16 글자 크기 ================= */
await section('F-16 글자 크기', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '강경불고기')], [tx('t0', 's0', '충전', 50000)]));
  const sizes = await page.evaluate(() => {
    document.querySelector('.store-card').click();
    const fs = s => { const e = document.querySelector(s); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; };
    return { privacy: fs('#screen-home .privacy-note'), label: fs('.label'), bal: fs('.s-bal-label'), role: fs('#appbar .rolemark'), tl: fs('.sky-card .t-label'), reg: fs('.sky-card .t-region') };
  });
  ok(sizes.privacy >= 14, '음성 입력 개인정보 안내 ≥14px — ' + sizes.privacy);
  ok(sizes.label >= 12 && sizes.bal >= 12 && sizes.role >= 12 && sizes.tl >= 12 && sizes.reg >= 12, '작은 라벨 ≥12px — ' + JSON.stringify(sizes));
  await ctx.close();
});

/* ================= F-17 서비스워커 ================= */
await section('F-17 서비스워커(정적 검사)', async () => {
  const sw = readFileSync(ROOT + '/sw.js', 'utf-8');
  ok(/3500/.test(sw) && /Promise\.race/.test(sw), 'HTML은 3.5초 기다린 뒤 캐시로 연다');
  ok(/bapjangbu-staff-v(\d+)/.test(sw) && +sw.match(/bapjangbu-staff-v(\d+)/)[1] >= 8, '캐시 이름을 v8 이상으로 올렸다');
});

/* ================= F-18 백업 ================= */
await section('F-18 백업', async () => {
  const old = ymd(dayOff(-40));
  const ctx = await newCtx(() => {
    window.__revoked = [];
    const orig = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = u => { window.__revoked.push(u); orig(u); };
  });
  const page = await openApp(ctx, D([{ ...st('s0', '강경불고기'), createdAt: old }], [tx('t0', 's0', '충전', 50000, old)]));
  ok(await visible(page, '#backup-reminder'), '백업한 적 없이 30일이 지나면 홈에 백업 알림이 뜬다');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('#backup-reminder .btn:not(.gray)')]);
  ok(!!dl, '[지금 백업]이 파일을 내려받는다');
  ok(await page.evaluate(k => localStorage.getItem(k + '_backup_at'), KEY) === TODAY, '마지막 백업 날짜를 기억한다');
  ok(await page.evaluate(() => window.__revoked.length) === 0, '내려받기 주소를 바로 해제하지 않는다(늦춰서 해제)');
  ok(!(await visible(page, '#backup-reminder')), '백업하면 알림이 사라진다');
  await page.evaluate(() => showScreen('screen-manage'));
  ok(new RegExp('마지막 백업: ' + TODAY).test(await page.evaluate(() => document.getElementById('screen-manage').innerText)), '관리 화면에 마지막 백업 날짜가 보인다');
  // 복원 확인창: 현재 N건 → 백업 M건
  const backup = JSON.stringify(D([st('b0', '만리성'), st('b1', '정든밥집')], [tx('x0', 'b0', '충전', 9000), tx('x1', 'b0', '사용', 9000), tx('x2', 'b1', '충전', 18000)]));
  await page.setInputFiles('#restore-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await page.waitForTimeout(300);
  const ask = await page.evaluate(() => document.getElementById('modal-ask').classList.contains('show') ? document.getElementById('modal-ask').innerText : '');
  ok(/음식점 1곳 · 기록 1건/.test(ask) && /음식점 2곳 · 기록 3건/.test(ask), '복원 확인창에 "현재 1건 → 백업 3건"을 보여준다');
  await page.click('#ask-ok');
  await page.waitForTimeout(150);
  ok((await stored(page)).transactions.length === 3, '확인하면 백업 내용으로 바뀐다');
  ok(dialogs === 0, '백업·복원에 기기 기본 팝업을 쓰지 않는다');
  await ctx.close();
});

ok(pageErrors.length === 0, '페이지 예외 없음' + (pageErrors.length ? ' — ' + pageErrors.slice(0, 3).join(' | ') : ''));

await browser.close();
srv.close();
console.log(`\n결과: ${pass} 통과, ${fail} 실패`);
process.exit(fail ? 1 : 0);
