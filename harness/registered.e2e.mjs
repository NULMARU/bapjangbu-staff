// 실행: node harness/registered.e2e.mjs
//   Playwright는 이 리포에 없다 — 본체 리포(Prepaid_PWA)의 node_modules를 그대로 쓴다.
// "우리 지역의 밥장부 음식점" 목록(/api/registered-list) + 검색 결과 "밥장부 받음" 배지 +
// 네이버 지도 링크 검증. 서버는 목으로 대신하고 클라이언트 동작만 본다.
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

const XSS_NAME = '<img src=x onerror=window.__xss=1>악성가게';
const REG_ROWS = [
  { restaurant_id: '3040000-101-2026-00283', restaurant_name: '도쿄오므라이스 광진본점', district: '서울특별시 광진구' },
  { restaurant_id: '3040000-101-2026-00999', restaurant_name: '정든밥집', district: '서울특별시 광진구' },
  { restaurant_id: '3040000-101-2026-00777', restaurant_name: XSS_NAME, district: '서울특별시 광진구' },
];
const ZIP_ROWS = [
  { restaurant_id: '3040000-101-2026-00283', name: '도쿄오므라이스 광진본점', address: '서울특별시 광진구 광나루로20길 13-10, 1층 (화양동)', status: '영업/정상', zip: '05021' },
  { restaurant_id: '3040000-101-2026-11111', name: '미등록분식', address: '서울특별시 광진구 광나루로20길 15 (화양동)', status: '영업/정상', zip: '05021' },
];

const browser = await chromium.launch();
const ctx = await browser.newContext();
// 외부 요청 차단 — 목으로 대신하지 않은 요청은 모두 끊는다(라이브 서버·zipmap에 닿지 않게). 아래 목 route가 먼저 잡는다.
await ctx.route(u => !/^http:\/\/127\.0\.0\.1[:/]/.test(String(u)), route => route.abort());
const regCalls = [];
await ctx.route('**/api/registered-list**', route => {
  const u = new URL(route.request().url());
  regCalls.push(u.search);
  route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ restaurants: REG_ROWS }) });
});
await ctx.route('**/api/restaurants**', route => {
  const u = new URL(route.request().url());
  route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(u.searchParams.get('zip') === '05021' ? ZIP_ROWS : []) });
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(base, { waitUntil: 'networkidle' });

// 최초 설정(기본 선택 = 광진구) → 홈 → 음식점 등록 모달
await page.click('#btn-setup-done');
await page.waitForSelector('#screen-home', { state: 'visible' });
await page.evaluate(() => openStoreModal());
await page.waitForSelector('#modal-store.show');
await page.waitForFunction(() => document.querySelectorAll('#reg-list .sr-item').length > 0, null, { timeout: 8000 }).catch(() => {});

// ① 구 이름만 저장돼 있어도(광진구) 서울로 확정해 목록을 부른다
ok(regCalls.length > 0, '/api/registered-list 를 호출한다');
ok(regCalls.some(s => s.includes('sido=' + encodeURIComponent('서울특별시')) && s.includes('sigungu=' + encodeURIComponent('광진구'))), '광진구 → 서울특별시 광진구로 확정해 조회한다');
const regNames = await page.$$eval('#reg-list .sr-item b', els => els.map(e => e.textContent));
ok(regNames.includes('도쿄오므라이스 광진본점') && regNames.includes('정든밥집'), '등록 음식점 목록이 뜬다 (' + regNames.length + '건)');

// ② XSS 이름은 글자로만 보인다(마크업 미해석)
const xssImg = await page.$$eval('#reg-list img', els => els.length);
const xssRun = await page.evaluate(() => window.__xss === 1);
ok(xssImg === 0 && !xssRun && regNames.some(n => n.includes('악성가게')), '악성 이름이 글자로만 보인다(스크립트 미실행)');

// ③ 네이버 지도 링크 — 새 탭·noopener·값 인코딩
const mapLink = await page.$eval('#reg-list .sr-item .sr-map', a => ({ href: a.href, target: a.target, rel: a.rel }));
ok(mapLink.href.startsWith('https://map.naver.com/p/search/'), '지도 링크가 네이버 지도 검색으로 간다');
ok(mapLink.target === '_blank' && /noopener/.test(mapLink.rel), '지도 링크는 새 탭 + noopener');
// 이름은 safeText로 <> 제거 후 링크에 실린다 — 원문 마크업이 href에 남지 않아야 한다.
const xssHref = await page.$$eval('#reg-list .sr-item', divs => {
  const d = divs.find(x => x.querySelector('b').textContent.includes('악성가게'));
  return d ? d.querySelector('.sr-map').getAttribute('href') : '';
});
ok(xssHref.startsWith('https://map.naver.com/p/search/') && !xssHref.includes('<') && !xssHref.includes(encodeURIComponent('<')), '악성 이름은 정화된 값만 링크에 실린다');

// ④ 목록 행을 누르면 restaurantId까지 등록된다
await page.$$eval('#reg-list .sr-item', divs => { divs.find(x => x.querySelector('b').textContent === '정든밥집').click(); });
const saved = await page.evaluate(() => {
  const d = JSON.parse(localStorage.getItem('bapjangbu_staff_v1'));
  return d.stores.find(s => s.name === '정든밥집') || null;
});
ok(saved && saved.restaurantId === '3040000-101-2026-00999', '탭 한 번에 관리번호까지 저장된다');

// ⑤ 검색 결과의 "밥장부 받음" 배지 — 등록 목록에 있는 가게만
await page.evaluate(() => openStoreModal());
await page.fill('#store-search', '05021');
await page.waitForFunction(() => document.querySelectorAll('#store-search-result .sr-item').length > 0, null, { timeout: 8000 }).catch(() => {});
const badged = await page.$$eval('#store-search-result .sr-item', divs => divs.map(d => ({ name: d.querySelector('b').textContent, badge: !!d.querySelector('.sr-bapjang') })));
ok(badged.find(x => x.name === '도쿄오므라이스 광진본점')?.badge === true, '등록 목록에 있는 가게에는 「밥장부 받음」 배지가 붙는다');
ok(badged.find(x => x.name === '미등록분식')?.badge === false, '등록 안 된 가게에는 배지가 없다');
const srMap = await page.$$eval('#store-search-result .sr-item .sr-map', els => els.length);
ok(srMap === badged.length, '검색 결과 모든 행에 지도 링크가 있다');

// ⑥ 시·도를 확정할 수 없는 지역(중구)은 조회하지 않고 안내만 한다
const before = regCalls.length;
await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('bapjangbu_staff_v1')); d.settings.region = '중구'; localStorage.setItem('bapjangbu_staff_v1', JSON.stringify(d)); });
await page.reload({ waitUntil: 'networkidle' });
await page.evaluate(() => openStoreModal());
await page.waitForSelector('#modal-store.show');
await page.waitForTimeout(400);
const hintTxt = await page.textContent('#reg-list');
ok(regCalls.length === before, '중구(전국 중복 이름)는 시·도 추측 조회를 하지 않는다');
ok(/시·도와 함께 설정/.test(hintTxt), '시·도를 포함해 설정하라는 안내가 뜬다');

ok(errors.length === 0, '페이지 예외 없음' + (errors.length ? ' — ' + errors[0] : ''));

await browser.close();
srv.close();
console.log(`\n결과: ${pass} 통과, ${fail} 실패`);
process.exit(fail ? 1 : 0);
