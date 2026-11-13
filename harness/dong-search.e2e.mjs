// 실행: node harness/dong-search.e2e.mjs
//   Playwright는 이 리포에 없다 — 본체 리포(Prepaid_PWA)의 node_modules를 그대로 쓴다.
// 지역명(동) 검색 검증 — zipmap(본체 앱 출처)·공공 API를 목으로 재현하고 클라이언트 동작만 본다.
// ① 문구("음식점명, 지역명") ② 동만 치면 버튼으로 시작(자동 실행 금지)·이름 등록 금지
// ③ 동네 전체 목록 ④ 이름+동네는 찾는 즉시 멈춤 ⑤ 페이지 예외 없음
import { chromium } from '/Users/spacenulmaru/Prepaid_PWA/node_modules/playwright/index.mjs';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srv = http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  const file = p === '/' ? '/index.html' : p;
  try {
    const body = readFileSync(ROOT + file);
    res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
    res.end(body);
  } catch (_) { res.writeHead(404); res.end('nf'); }
});
await new Promise(r => srv.listen(0, r));
const base = 'http://127.0.0.1:' + srv.address().port + '/';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('✅ ' + m); } else { fail++; console.log('❌ ' + m); } };
const cors = { 'Access-Control-Allow-Origin': '*' };

const GUUI_ZIPS = ['05011', '05012', '05013', '05014', '05015', '05016'];
const ROWS = {
  '05013': [
    { restaurant_id: '3040000-101-2026-90013', name: '도쿄분식 구의점', address: '서울특별시 광진구 구의동 12-3', status: '영업/정상', zip: '05013' },
    { restaurant_id: '3040000-101-2026-90014', name: '구의동밥집', address: '서울특별시 광진구 구의동 45-6', status: '영업/정상', zip: '05013' },
  ],
  '05015': [{ restaurant_id: '3040000-101-2026-90015', name: '늦은집', address: '서울특별시 광진구 구의동 77-1', status: '영업/정상', zip: '05015' }],
};

const browser = await chromium.launch();
const ctx = await browser.newContext();
// 외부 요청 차단 — 목으로 대신하지 않은 요청은 모두 끊는다(라이브 서버·zipmap에 닿지 않게). 아래 목 route가 먼저 잡는다.
await ctx.route(u => !/^http:\/\/127\.0\.0\.1[:/]/.test(String(u)), route => route.abort());
const calls = [];
await ctx.route('**/zipmap/index.json', route => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ v: 1, sido: [{ name: '서울특별시', slug: 'seoul', sigungu: ['광진구'] }] }) }));
await ctx.route('**/zipmap/seoul.json', route => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ '광진구': { '구의동': GUUI_ZIPS } }) }));
await ctx.route('**/api/registered-list**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '{"restaurants":[]}' }));
await ctx.route('**/api/restaurants**', route => {
  const u = new URL(route.request().url());
  const zip = u.searchParams.get('zip') || '', q = u.searchParams.get('q') || '';
  calls.push({ q, zip });
  let rows = (ROWS[zip] || []).slice();
  if (q) rows = rows.filter(r => r.name.replace(/\s/g, '').includes(q.replace(/\s/g, '')));
  route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(rows) });
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(base, { waitUntil: 'networkidle' });
await page.click('#btn-setup-done');
await page.waitForSelector('#screen-home', { state: 'visible' });
await page.evaluate(() => openStoreModal());
await page.waitForSelector('#modal-store.show');

// ① 문구
const ph = await page.getAttribute('#store-search', 'placeholder');
ok(ph.includes('음식점명, 지역명'), '검색창 안내가 "음식점명, 지역명"이다 — ' + ph);
ok((await page.textContent('#store-search-hint')).includes('동네 이름(지역명)'), '하단 도움말도 지역명을 안내한다');

// ② 동만 치면: 버튼으로 시작(자동 실행 금지) + 동 이름을 가게로 등록하라고 권하지 않음
await page.fill('#store-search', '구의동');
await page.waitForTimeout(800);
ok(calls.filter(c => c.zip).length === 0, '동 이름만으로는 자동으로 우편번호 순회를 시작하지 않는다(버튼 대기)');
const btnTxt = await page.textContent('#store-search-result');
ok(btnTxt.includes('『구의동』 동네 전체에서 음식점 찾기'), '[『구의동』 동네 전체에서 음식점 찾기] 버튼이 뜬다');
ok(!btnTxt.includes('이 이름으로 바로 등록'), '동 이름을 가게 이름으로 등록하라고 권하지 않는다');

// ③ 버튼 → 동네 전체 목록
await page.click('.sr-quick-add');
await page.waitForFunction(() => document.querySelectorAll('#store-search-result .sr-item').length >= 3, null, { timeout: 10000 });
const names = await page.$$eval('#store-search-result .sr-item b', els => els.map(e => e.textContent));
ok(names.includes('도쿄분식 구의점') && names.includes('늦은집'), '동네 전체(모든 구역)의 가게가 나온다 — ' + names.length + '곳');
ok(calls.filter(c => c.zip).every(c => GUUI_ZIPS.includes(c.zip)), '순회는 구의동 구역만 두드린다');
ok(calls.filter(c => c.zip).length === GUUI_ZIPS.length, '동네 전 구역을 정확히 한 번씩 돌았다');
const mapCnt = await page.$$eval('#store-search-result .sr-item .sr-map', els => els.length);
ok(mapCnt === names.length, '모든 행에 네이버 지도 링크가 있다');

// 행 탭 → restaurantId까지 등록
await page.$$eval('#store-search-result .sr-item', divs => { divs.find(d => d.querySelector('b').textContent === '구의동밥집').click(); });
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bapjangbu_staff_v1')).stores.find(s => s.name === '구의동밥집'));
ok(saved && saved.restaurantId === '3040000-101-2026-90014', '탭 한 번에 관리번호까지 등록된다');

// ④ 이름+동네: 찾는 즉시 멈춤 + q 유지
await page.evaluate(() => openStoreModal());
calls.length = 0;
await page.fill('#store-search', '구의동 도쿄');
await page.waitForTimeout(800);
await page.waitForSelector('.sr-quick-add', { timeout: 8000 });
ok((await page.textContent('.sr-quick-add')).includes('「도쿄」 찾기'), '이름+동네면 버튼이 "「도쿄」 찾기"로 뜬다');
await page.click('.sr-quick-add');
await page.waitForFunction(() => [...document.querySelectorAll('#store-search-result .sr-item b')].some(b => b.textContent === '도쿄분식 구의점'), null, { timeout: 10000 });
const scan = calls.filter(c => c.zip);
ok(scan.every(c => c.q === '도쿄'), '가게 이름 조건을 유지한 채 구역만 바꾼다');
ok(scan.length <= 3, '찾은 배치(3구역)에서 즉시 멈춘다 — 실제 ' + scan.length + '회');

ok(errors.length === 0, '페이지 예외 없음' + (errors.length ? ' — ' + errors[0] : ''));

await browser.close();
srv.close();
console.log(`\n결과: ${pass} 통과, ${fail} 실패`);
process.exit(fail ? 1 : 0);
