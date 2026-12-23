// 실행: node harness/beta60.e2e.mjs            (이 리포의 index.html·sw.js)
//       STAFF_ROOT=<폴더> node harness/beta60.e2e.mjs   (다른 사본 — 수정 전 코드에서 실패하는지 확인용)
//   Playwright는 이 리포에 없다 — 본체 리포(Prepaid_PWA)의 node_modules를 그대로 쓴다.
// beta.60 직원용 앱 수정(전수 검토 2026-11-15 '출시 전' 10건: 2·3·5·6·7·8·9·11·12·13) 검증.
// 외부 요청은 전부 끊고 중계 서버·zipmap은 목으로 대신한다. 기기 기본 팝업은 0회여야 한다.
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

const st = (id, name, dong = '', extra = {}) => ({ id, name, dong, source: '자유입력', createdAt: TODAY, ...extra });
const tx = (id, storeId, type, amount, date = TODAY, memo = '') => ({ id, storeId, type, amount, date, memo, inputMethod: '버튼' });
const D = (stores, transactions, region = '서울 광진구') => ({ settings: { region }, stores, transactions });

// ---- 목 서버 ----
const mock = {
  restaurants: () => ({ status: 200, body: [] }),   // (url) => {status, body, delay?}
  zipmap: { '광진구': { '구의동': ['05011', '05012', '05013'] } },
  calls: [],
};
const browser = await chromium.launch();
async function newCtx(initScript) {
  const ctx = await browser.newContext({ acceptDownloads: true });
  await ctx.route(u => !/^http:\/\/127\.0\.0\.1[:/]/.test(String(u)), route => route.abort());
  await ctx.route('**/zipmap/index.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ v: 1, sido: [{ name: '서울특별시', slug: 'seoul', sigungu: Object.keys(mock.zipmap) }] }) }));
  await ctx.route('**/zipmap/seoul.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(mock.zipmap) }));
  await ctx.route('**/api/registered-list**', r => { mock.calls.push({ kind: 'reg', url: r.request().url() }); r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ restaurants: [] }) }); });
  await ctx.route('**/api/restaurants**', async r => {
    const u = new URL(r.request().url());
    mock.calls.push({ kind: 'rest', q: u.searchParams.get('q') || '', zip: u.searchParams.get('zip') || '', region: u.searchParams.get('region') || '' });
    const out = mock.restaurants(u);
    if (out.delay) await new Promise(res => setTimeout(res, out.delay));
    await r.fulfill({ status: out.status, contentType: 'application/json', headers: cors, body: JSON.stringify(out.body) }).catch(() => {});
  });
  if (initScript) await ctx.addInitScript(initScript);
  return ctx;
}
const pageErrors = [];
let dialogs = 0;
async function openApp(ctx, data, extraLs) {
  const page = await ctx.newPage();
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('dialog', d => { dialogs++; d.dismiss().catch(() => {}); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  // 문장으로 입력은 선택 기능(기본 끔)이 됐다 — 이 하니스는 문장 입력을 검사하므로 켠 기기로 연다(기본 끔은 personal.e2e가 본다)
  await page.evaluate(([k, v, extra]) => {
    localStorage.setItem(k + '_nl', '1');
    if (v !== null) localStorage.setItem(k, v);
    for (const [kk, vv] of Object.entries(extra || {})) localStorage.setItem(kk, vv);
  }, [KEY, data === undefined ? null : (typeof data === 'string' ? data : JSON.stringify(data)), extraLs || null]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(150);
  return page;
}
const stored = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const toastText = page => page.evaluate(() => document.getElementById('toast').textContent);
const visible = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return !!(e && e.offsetParent !== null && e.getBoundingClientRect().height > 0); }, sel);
const askOpen = page => page.evaluate(() => document.getElementById('modal-ask').classList.contains('show'));
const cardText = page => page.evaluate(() => document.getElementById('nl-confirm').innerText);
async function section(name, fn) {
  console.log('\n── ' + name);
  try { await fn(); } catch (e) { ok(false, name + ' — 예외: ' + String(e.message || e).split('\n')[0]); }
}
async function parseCard(page, text) {
  await page.fill('#nl-input', text);
  await page.click('#btn-nl-parse');
  await page.waitForTimeout(80);
}

/* ================= 2 전체 초기화 ================= */
await section('2 전체 초기화 — 보관 원본까지 지운다', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '만리성')], [tx('t0', 's0', '충전', 9000)]),
    { [KEY + '_rescue']: '{"예전":"원본 — 홍길동 010"}', [KEY + '_backup_at']: TODAY });
  await page.evaluate(() => showScreen('screen-manage'));
  ok(await page.evaluate(() => !!document.getElementById('btn-rescue-download')), '(준비) 관리 화면에 보관한 원본이 보인다');
  await page.evaluate(() => document.getElementById('btn-reset').click());
  await page.waitForTimeout(80);
  await page.click('#ask-ok');
  await page.waitForTimeout(80);
  ok(/보관한 읽지 못한 원본도 함께 지워져요/.test(await page.evaluate(() => document.getElementById('ask-body').innerText)), '두 번째 확인창에 "보관한 원본도 함께 지워져요"를 알린다');
  await page.click('#ask-ok');
  await page.waitForTimeout(150);
  const ls = await page.evaluate(k => [localStorage.getItem(k), localStorage.getItem(k + '_rescue'), localStorage.getItem(k + '_backup_at')], KEY);
  ok(ls[0] === null, '장부 키가 지워진다');
  ok(ls[1] === null, '복구 원본(_rescue)도 지워진다');
  ok(ls[2] === null, '마지막 백업 날짜도 지워진다');
  ok(/초기화했어요/.test(await toastText(page)), '다 지웠을 때만 "초기화했어요"');
  // 다시 시작해도 예전 원본을 내려받을 길이 남지 않는다(메모리 상태까지 비움)
  await page.evaluate(() => { document.getElementById('setup-region').value = '서울 광진구'; });
  await page.click('#btn-setup-done');
  await page.waitForTimeout(100);
  await page.evaluate(() => showScreen('screen-manage'));
  ok(await page.evaluate(() => !document.getElementById('btn-rescue-download')), '다시 설정한 뒤 관리 화면에 예전 원본 내려받기가 없다');
  ok(await page.evaluate(() => !document.getElementById('banner-rescue')), '예전 원본 알림 띠도 남지 않는다');
  await ctx.close();
});
await section('2 전체 초기화 — 지우기 실패 시 성공이라고 말하지 않는다', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '만리성')], [tx('t0', 's0', '충전', 9000)]));
  await page.evaluate(k => {
    Storage.prototype.removeItem = function () { /* 브라우저가 지우기를 막은 상황 — 조용히 아무것도 안 함 */ };
  }, KEY);
  await page.evaluate(() => { showScreen('screen-manage'); document.getElementById('btn-reset').click(); });
  await page.waitForTimeout(80);
  await page.click('#ask-ok'); await page.waitForTimeout(80);
  await page.click('#ask-ok'); await page.waitForTimeout(150);
  ok(!/초기화했어요/.test(await toastText(page)), '지우지 못했으면 "초기화했어요"라고 하지 않는다 — 토스트: ' + await toastText(page));
  ok(await visible(page, '#banner-save-fail') && /지우지 못했어요/.test(await page.evaluate(() => document.getElementById('banner-save-fail').innerText)), '지우지 못했다는 안내가 화면에 남는다');
  ok(await page.evaluate(() => db.transactions.length) === 1, '화면도 실제로 남은 장부를 보여준다(빈 장부로 바꾸지 않음)');
  ok((await stored(page)).transactions.length === 1, '(확인) 저장소에는 그대로 남아 있다');
  await ctx.close();
});

/* ================= 3 원본 내려받기 → 확인 뒤 잠금 해제 ================= */
await section('3 원본 내려받기 확인', async () => {
  const ctx = await newCtx();
  const broken = '{"settings":{"region":"서울 광진구"},"stores":[{"id":"s0","name":"만리성"';
  const page = await openApp(ctx, broken, { [KEY + '_rescue']: '{"다른":"예전 보관본"}' });
  ok(await page.evaluate(() => writeLocked) === true, '(준비) 원본을 따로 보관하지 못해 저장이 잠겨 있다');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#banner-rescue .btn:not(.gray)')]);
  ok(!!dl, '[읽지 못한 원본 내려받기]가 파일을 내려받는다');
  await page.waitForTimeout(100);
  ok(await page.evaluate(() => writeLocked) === true, '내려받기를 눌렀다는 것만으로 잠금을 풀지 않는다');
  ok(await askOpen(page) && /파일이 보이나요/.test(await page.evaluate(() => document.getElementById('modal-ask').innerText)), '앱 안 창으로 "파일이 보이나요?"를 묻는다');
  await page.click('#ask-cancel');
  await page.waitForTimeout(80);
  ok(await page.evaluate(() => writeLocked) === true, '[아직 안 보여요]면 잠금을 그대로 둔다');
  ok(await page.evaluate(() => saveDB()) === false && await page.evaluate(k => localStorage.getItem(k), KEY) === broken, '잠금 중에는 저장해도 원본 키를 덮지 않는다');
  await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#banner-rescue .btn:not(.gray)')]);
  await page.waitForTimeout(80);
  await page.click('#ask-ok');
  await page.waitForTimeout(80);
  ok(await page.evaluate(() => writeLocked) === false, '[네, 보여요]를 누른 뒤에만 잠금을 푼다');
  ok(dialogs === 0, '기기 기본 팝업을 쓰지 않는다');
  await ctx.close();
});

/* ================= 5 문장을 고치면 예전 인식 결과를 버린다 ================= */
await section('5 문장 고침·재인식 실패', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '만리성')], [tx('t0', 's0', '충전', 9000)]));
  await parseCard(page, '만리성에 9000원 충전');
  ok(!!(await page.$('#btn-nl-save')), '(준비) 확인 카드가 뜬다');
  await page.fill('#nl-input', '만리성에 90000원 충전');
  await page.waitForTimeout(80);
  ok(!(await page.$('#btn-nl-save')) && (await page.evaluate(() => document.getElementById('nl-confirm').innerHTML)) === '', '문장을 고치면 예전 확인 카드(9,000원)가 사라진다');
  ok(await page.evaluate(() => nlPending) === null, '확인 대기 결과(nlPending)도 버린다');
  await page.click('#btn-nl-parse');
  ok(/90,000원/.test(await cardText(page)), '다시 인식하면 고친 금액(90,000원)으로 나온다');
  await page.fill('#nl-input', '');
  await page.click('#btn-nl-parse');   // 빈 문장 → 인식 실패
  await page.waitForTimeout(80);
  ok(await page.evaluate(() => nlPending === null && document.getElementById('nl-confirm').innerHTML === ''), '다시 인식에 실패하면 예전 카드가 남지 않는다');
  await page.evaluate(() => { document.getElementById('nl-input').value = '만리성에 9000원 충전'; document.getElementById('btn-nl-parse').click(); });
  await page.evaluate(() => { nlPending = parseNL('만리성에 9000원 충전'); renderNLConfirm(); document.getElementById('nl-input').value = '?'; document.getElementById('btn-nl-parse').click(); });
  ok(await page.evaluate(() => nlPending === null), '알아듣지 못한 문장으로 다시 인식하면 예전 결과를 버린다');
  ok((await stored(page)).transactions.length === 1, '고친 뒤 예전 결과로 저장된 기록이 없다');
  await ctx.close();
});

/* ================= 6 충전·사용 말이 함께 ================= */
await section('6 유형 모호', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '만리성')], [tx('t0', 's0', '충전', 9000)]));
  const g = await page.evaluate(() => ['만리성에서 충전한 돈으로 오늘 9000원 사용했어', '만리성에 27000원 충전', '만리성에서 9000원 썼어', '만리성에 입금하고 결제했어 9000원']
    .map(t => { const r = parseNL(t); return { type: r.type, amb: !!r.typeAmbiguous }; }));
  ok(g[0].type === null && g[0].amb, '「충전한 돈으로 … 사용했어」는 유형을 정하지 않는다 — ' + JSON.stringify(g[0]));
  ok(g[1].type === '충전' && !g[1].amb, '충전 말만 있으면 충전');
  ok(g[2].type === '사용' && !g[2].amb, '사용 말만 있으면 사용');
  ok(g[3].type === null && g[3].amb, '입금·결제가 함께 있어도 고르게 한다');
  await parseCard(page, '만리성에서 충전한 돈으로 오늘 9000원 사용했어');
  ok(!(await page.$('#btn-nl-save')), '고르기 전에는 [저장]이 없다');
  ok(/충전인지 사용인지 골라 주세요/.test(await cardText(page)), '이유를 한 줄로 알린다');
  ok((await page.$$('#nl-confirm [data-pick-type]')).length === 2, '[사용]·[충전] 고르기 버튼이 있다');
  await page.click('#nl-confirm [data-pick-type="사용"]');
  await page.waitForTimeout(60);
  ok(!!(await page.$('#btn-nl-save')), '고르면 [저장]이 나온다');
  await page.click('#btn-nl-save');
  await page.waitForTimeout(100);
  const t = (await stored(page)).transactions.find(x => x.inputMethod === '자연어');
  ok(t && t.type === '사용' && t.amount === 9000, '고른 유형(사용)으로 저장된다');
  ok(await page.evaluate(() => storeBalance('s0')) === 0, '잔액 0원(충전으로 뒤집혀 18,000원이 되지 않음)');
  await ctx.close();
});

/* ================= 7 같은 상호 여러 지점 ================= */
await section('7 같은 상호 다른 지점', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '미소김밥', '중곡동'), st('s1', '미소김밥', '구의동'), st('s2', '만리성')], [tx('t0', 's0', '충전', 9000), tx('t1', 's1', '충전', 9000)]));
  const g = await page.evaluate(() => ['구의동 미소김밥에 9000원 충전', '미소김밥 중곡동 9000원 사용', '미소김밥에 9000원 충전', '만리성에 9000원 충전']
    .map(t => { const r = parseNL(t); return { id: r.store ? r.store.id : null, n: (r.storeChoices || []).length }; }));
  ok(g[0].id === 's1', '「구의동 미소김밥」은 구의동 지점 — 실제 ' + g[0].id);
  ok(g[1].id === 's0', '「미소김밥 중곡동」은 중곡동 지점 — 실제 ' + g[1].id);
  ok(g[2].id === null && g[2].n === 2, '동 이름이 없으면 먼저 등록한 곳으로 정하지 않고 지점 2곳을 고르게 한다');
  ok(g[3].id === 's2' && g[3].n === 0, '상호가 하나뿐이면 그대로');
  await parseCard(page, '미소김밥에 9000원 충전');
  ok(!(await page.$('#btn-nl-save')) && /어느 지점인지 골라 주세요/.test(await cardText(page)), '지점을 고르기 전에는 [저장]이 없고 이유를 알린다');
  const btns = await page.$$eval('#nl-c-branch button', els => els.map(e => e.textContent));
  ok(btns.length === 2 && btns.includes('구의동') && btns.includes('중곡동'), '지점 버튼(동 이름)이 둘 — ' + btns.join(','));
  ok(!(await page.$('#btn-nl-register')), '등록된 가게이므로 [음식점 등록]을 권하지 않는다');
  await page.click('#nl-c-branch button[data-pick-store="s1"]');
  await page.waitForTimeout(60);
  await page.click('#btn-nl-save');
  await page.waitForTimeout(100);
  const t = (await stored(page)).transactions.find(x => x.inputMethod === '자연어');
  ok(t && t.storeId === 's1', '고른 지점(구의동)에 저장된다');
  await ctx.close();
});

/* ================= 8 '지난달 3일' 등 남은 날짜 말 ================= */
await section('8 날짜 — 남은 날짜 말', async () => {
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '만리성')], [tx('t0', 's0', '충전', 90000)]));
  const now = new Date();
  const lastM3 = ymd(new Date(now.getFullYear(), now.getMonth() - 1, 3, 12));
  const thisM1 = ymd(new Date(now.getFullYear(), now.getMonth(), 1, 12));
  const g = await page.evaluate(() => ['만리성에서 지난달 3일 9000원 사용', '만리성 저번 달 3일 9000원', '만리성 이번달 1일 9000원', '만리성 지난주 3일 9000원', '만리성 11월 3일 9000원', '만리성 지난주 9000원']
    .map(t => { const r = parseNL(t); return { date: r.date, warn: r.dateWarn || '', amount: r.amount }; }));
  ok(g[0].date === lastM3 && g[0].warn === '' && g[0].amount === 9000, '「지난달 3일」은 지난달 3일(' + lastM3 + ') — 실제 ' + JSON.stringify(g[0]));
  ok(g[1].date === lastM3 && g[1].warn === '', '「저번 달 3일」도 지난달 3일');
  ok(g[2].date === thisM1 && g[2].warn === '', '「이번달 1일」은 이번 달 1일');
  ok(g[3].warn === 'conflict' && g[3].date === TODAY, '「지난주 3일」은 날짜를 정하지 않고 고르게 한다 — 실제 ' + JSON.stringify(g[3]));
  ok(g[4].warn === '' && g[5].warn === 'unknown', '기존 해석(11월 3일·지난주 단독)은 그대로');
  await parseCard(page, '만리성 지난주 3일 9000원 사용');
  ok(!(await page.$('#btn-nl-save')) && !!(await page.$('#nl-c-date-input')), '날짜를 고르기 전에는 [저장]이 없고 날짜 칸이 있다');
  ok(/날짜 칸에서 그날을 골라 주세요/.test(await cardText(page)), '이유를 한 줄로 알린다');
  const pick = ymd(dayOff(-9));
  await page.fill('#nl-c-date-input', pick);
  await page.dispatchEvent('#nl-c-date-input', 'change');
  await page.waitForTimeout(60);
  ok(!!(await page.$('#btn-nl-save')), '날짜를 고르면 [저장]이 나온다');
  await page.click('#btn-nl-save');
  await page.waitForTimeout(100);
  const t = (await stored(page)).transactions.find(x => x.inputMethod === '자연어');
  ok(t && t.date === pick, '고른 날짜로 저장된다');
  // 앞으로 올 날은 날짜 칸에서도 막는다
  await parseCard(page, '만리성 지난주 3일 9000원 사용');
  await page.evaluate(d => { const i = document.getElementById('nl-c-date-input'); i.value = d; i.dispatchEvent(new Event('change')); }, ymd(dayOff(3)));
  await page.waitForTimeout(60);
  ok(!(await page.$('#btn-nl-save')), '앞으로 올 날을 고르면 [저장]이 나오지 않는다');
  await ctx.close();
});

/* ================= 9 문장에서 짐작한 이름을 바로 서버로 보내지 않기 ================= */
await section('9 짐작한 이름 서버 검색 금지', async () => {
  mock.calls = [];
  mock.restaurants = () => ({ status: 200, body: [] });
  const ctx = await newCtx();
  const page = await openApp(ctx, D([st('s0', '만리성')], [tx('t0', 's0', '충전', 9000)]));
  await parseCard(page, '홍길동에게 오늘 9000원 사용했어');
  ok(!!(await page.$('#btn-nl-register')), '(준비) 미등록 이름이라 [음식점 등록]이 보인다');
  await page.click('#btn-nl-register');
  await page.waitForTimeout(1200);
  const sent = mock.calls.filter(c => c.kind === 'rest' && /홍길동/.test(c.q));
  ok(sent.length === 0, '[음식점 등록]만으로는 짐작한 이름을 서버에 묻지 않는다 — ' + sent.length + '회');
  ok(await page.inputValue('#store-search') === '홍길동에게', '검색창에는 채워 둔다');
  ok(await visible(page, '#btn-sr-prefill-find'), '[찾기] 버튼으로 사용자가 직접 찾게 한다');
  ok(/짐작한 이름이에요/.test(await page.evaluate(() => document.getElementById('store-search-result').innerText)), '"문장에서 짐작한 이름" 안내가 보인다');
  ok(!/검색 결과가 없어요/.test(await page.evaluate(() => document.getElementById('store-search-result').innerText)), '찾지도 않았는데 "검색 결과가 없어요"라고 하지 않는다');
  await page.click('#btn-sr-prefill-find');
  await page.waitForTimeout(600);
  ok(mock.calls.some(c => c.kind === 'rest' && c.q === '홍길동에게'), '[찾기]를 누르면 그때 찾는다');
  await ctx.close();
});

/* ================= 11 지역을 바꾸면 이전 지역 검색 결과를 쓰지 않는다 ================= */
await section('11 검색 캐시와 지역', async () => {
  mock.calls = [];
  const rowsFor = q => q === '국밥' ? [
    { restaurant_id: 'GJ1', name: '광진국밥', address: '서울특별시 광진구 구의동 1-1' },
    { restaurant_id: 'HU1', name: '해운대국밥', address: '부산광역시 해운대구 우동 1-1' }] : q === '냉면' ? [
    { restaurant_id: 'HU2', name: '해운대냉면', address: '부산광역시 해운대구 우동 2-2' },
    { restaurant_id: 'GJ2', name: '광진냉면', address: '서울특별시 광진구 구의동 2-2' }] : [];
  mock.restaurants = u => ({ status: 200, body: rowsFor(u.searchParams.get('q') || ''), delay: u.searchParams.get('q') === '냉면' ? 1500 : 0 });
  const ctx = await newCtx();
  const page = await openApp(ctx, D([], []));
  const names = () => page.$$eval('#store-search-result .sr-item b', els => els.map(e => e.textContent));
  const setRegion = async r => {
    await page.evaluate(() => document.getElementById('modal-store').classList.remove('show'));
    await page.evaluate(() => openRegionModal());
    await page.selectOption('#region-select', '__free__');
    await page.fill('#region-free', r);
    await page.click('#btn-region-save');
    await page.waitForTimeout(80);
  };
  await page.evaluate(() => openStoreModal());
  await page.fill('#store-search', '국밥');
  await page.waitForTimeout(900);
  const n1 = await names();
  ok(n1.includes('광진국밥') && !n1.includes('해운대국밥'), '(준비) 서울 광진구에서는 광진구 가게만 — ' + n1.join(','));
  await setRegion('부산 해운대구');
  const before = mock.calls.filter(c => c.kind === 'rest').length;
  await page.evaluate(() => openStoreModal());
  await page.fill('#store-search', '국밥');
  await page.waitForTimeout(900);
  const n2 = await names();
  ok(n2.includes('해운대국밥') && !n2.includes('광진국밥'), '지역을 부산 해운대구로 바꾸면 같은 검색어도 새 지역 결과 — ' + n2.join(','));
  ok(mock.calls.filter(c => c.kind === 'rest').length > before, '이전 지역 결과(캐시)를 쓰지 않고 다시 묻는다');
  // 진행 중 요청: 응답이 오기 전에 지역을 바꾸면 늦게 온 옛 결과를 그리지 않는다
  await page.fill('#store-search', '냉면');
  await page.waitForTimeout(600);   // 350ms 뒤 요청 시작, 응답은 1.5초 뒤
  ok(await page.evaluate(() => live.status) === 'loading', '(준비) 냉면 검색이 진행 중');
  await page.evaluate(() => { openRegionModal(); document.getElementById('region-select').value = '서울 광진구'; document.getElementById('region-free-wrap').style.display = 'none'; document.getElementById('btn-region-save').click(); });
  await page.waitForTimeout(1800);
  ok(await page.evaluate(() => live.status) !== 'ok', '지역을 바꾼 뒤 늦게 온 옛 지역 응답은 결과로 쓰지 않는다 — live.status=' + await page.evaluate(() => live.status));
  ok(!(await names()).length, '화면에도 그리지 않는다');
  mock.restaurants = () => ({ status: 200, body: [] });
  await ctx.close();
});

/* ================= 12 서비스워커는 이 앱 캐시만 지운다 ================= */
await section('12 서비스워커 캐시 정리', async () => {
  const sw = readFileSync(ROOT + '/sw.js', 'utf-8');
  ok(/'bapjangbu-staff-v(\d+)'/.test(sw) && +sw.match(/'bapjangbu-staff-v(\d+)'/)[1] >= 9, '캐시 이름을 v9 이상으로 올렸다');
  const ctx = await newCtx();
  const page = await ctx.newPage();
  page.on('pageerror', e => pageErrors.push(String(e)));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const keys = await page.evaluate(async () => {
    await caches.open('other-app-v1');
    await caches.open('bapjangbu-staff-v7');
    const reg = await navigator.serviceWorker.register('sw.js');
    const w = reg.installing || reg.waiting || reg.active;
    if (w && w.state !== 'activated') await new Promise(r => { w.addEventListener('statechange', () => { if (w.state === 'activated') r(); }); setTimeout(r, 8000); });
    await new Promise(r => setTimeout(r, 300));
    return caches.keys();
  });
  ok(keys.includes('other-app-v1'), '같은 출처의 다른 앱 캐시는 지우지 않는다 — ' + keys.join(','));
  ok(!keys.includes('bapjangbu-staff-v7'), '이 앱의 옛 캐시는 지운다');
  ok(keys.some(k => /^bapjangbu-staff-v\d+$/.test(k) && k !== 'bapjangbu-staff-v7'), '새 캐시는 남는다');
  await ctx.close();
});

/* ================= 13 동네 검색 200곳 상한 뒤 [계속 찾기] ================= */
await section('13 동네 검색 200곳 상한', async () => {
  mock.calls = [];
  const zips = Array.from({ length: 10 }, (_, i) => String(5011 + i).padStart(5, '0'));
  mock.zipmap = { '광진구': { '구의동': zips } };
  mock.restaurants = u => {
    const z = u.searchParams.get('zip') || '';
    if (!z) return { status: 200, body: [] };
    return { status: 200, body: Array.from({ length: 30 }, (_, i) => ({ restaurant_id: z + '-' + i, name: '가게' + z + '-' + i, address: '서울특별시 광진구 구의동 ' + i })) };
  };
  const ctx = await newCtx();
  const page = await openApp(ctx, D([], []));
  await page.evaluate(() => openStoreModal());
  await page.waitForTimeout(300);
  await page.fill('#store-search', '구의동');
  await page.waitForTimeout(600);
  await page.click('.sr-quick-add');
  await page.waitForFunction(() => dongScan.status === 'done', null, { timeout: 10000 }).catch(() => {});
  const items1 = await page.evaluate(() => dongScan.items.length);
  ok(items1 >= 200 && items1 < 300, '(준비) 200곳을 넘기면 멈춘다 — ' + items1 + '곳');
  const txt = await page.evaluate(() => document.getElementById('store-search-result').innerText);
  ok(/가게 이름을 함께 넣어/.test(txt), '상한에 닿으면 가게 이름을 함께 넣어 범위를 좁히라고 안내한다');
  const before = mock.calls.filter(c => c.kind === 'rest' && c.zip).length;
  await page.click('#store-search-result .sr-scan-btn');
  await page.waitForFunction(() => dongScan.status === 'done', null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(200);
  const after = mock.calls.filter(c => c.kind === 'rest' && c.zip).length;
  ok(after > before, '[더 찾기]를 누르면 남은 구역을 실제로 더 묻는다 — 요청 ' + (after - before) + '회');
  ok(await page.evaluate(() => dongScan.items.length) === 300 && await page.evaluate(() => dongScan.zips.length) === 0, '남은 구역까지 이어 받아 300곳이 된다');
  mock.zipmap = { '광진구': { '구의동': ['05011', '05012', '05013'] } };
  mock.restaurants = () => ({ status: 200, body: [] });
  await ctx.close();
});

ok(dialogs === 0, '기기 기본 팝업(confirm/prompt/alert)은 한 번도 뜨지 않는다');
ok(pageErrors.length === 0, '페이지 예외 없음' + (pageErrors.length ? ' — ' + pageErrors.slice(0, 3).join(' | ') : ''));

await browser.close();
srv.close();
console.log(`\n결과: ${pass} 통과, ${fail} 실패`);
if (fails.length) console.log('실패 목록:\n - ' + fails.join('\n - '));
process.exit(fail ? 1 : 0);
