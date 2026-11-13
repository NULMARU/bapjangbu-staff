// 실행: node harness/zip-search.e2e.mjs
//   Playwright는 이 리포에 없다 — 본체 리포(Prepaid_PWA)의 node_modules를 그대로 쓴다.
//   경로가 다르면 아래 PLAYWRIGHT 상수와 ROOT만 고치면 된다.
// 직원용 앱 우편번호 검색 검증 — 공공 API는 목으로 대신하고 클라이언트 동작만 본다.
// (실 서버 직접 호출은 CORS 허용 출처가 아니라 로컬에서 재현 불가)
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

const browser = await chromium.launch();
const ctx = await browser.newContext();
// 외부 요청 차단 — 목으로 대신하지 않은 요청은 모두 끊는다(라이브 서버·zipmap에 닿지 않게). 아래 목 route가 먼저 잡는다.
await ctx.route(u => !/^http:\/\/127\.0\.0\.1[:/]/.test(String(u)), route => route.abort());
const seen = [];
const ZIP_ROWS = [
  { restaurant_id: '3040000-101-2026-00283', name: '도쿄오므라이스 광진본점', address: '서울특별시 광진구 광나루로20길 13-10, 1층 (화양동)', status: '영업/정상', zip: '05021' },
  { restaurant_id: '3040000-101-2026-00282', name: '계란품은덮밥 광진본점', address: '서울특별시 광진구 광나루로20길 13-10 (화양동)', status: '영업/정상', zip: '05021' },
];
await ctx.route('**/api/restaurants**', route => {
  const u = new URL(route.request().url());
  seen.push(u.search);
  const zip = u.searchParams.get('zip');
  // 실제 공공 API 회귀 재현: 한글 q(이름) 조건은 0건, 우편번호는 정상.
  route.fulfill({
    status: 200, contentType: 'application/json',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify(zip === '05021' ? ZIP_ROWS : []),
  });
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(base, { waitUntil: 'networkidle' });

// 최초 설정(광진구) → 홈
await page.click('#btn-setup-done');
await page.waitForSelector('#screen-home', { state: 'visible' });

// 음식점 등록 모달 열기
await page.evaluate(() => openStoreModal());
await page.waitForSelector('#modal-store.show');

// ① 우편번호 5자리 검색
await page.fill('#store-search', '05021');
await page.waitForFunction(() => document.querySelectorAll('#store-search-result .sr-item').length > 0, null, { timeout: 8000 }).catch(() => {});
const zipItems = await page.$$eval('#store-search-result .sr-item b', els => els.map(e => e.textContent));
ok(zipItems.includes('도쿄오므라이스 광진본점'), '우편번호 5자리 검색으로 실제 가게가 나온다 (' + zipItems.length + '건)');
ok(seen.some(s => s.includes('zip=05021')), '서버 호출에 zip 파라미터가 실린다');
ok(!seen.some(s => s.includes('zip=05021') && s.includes('q=')), '우편번호 검색에는 이름 조건을 함께 보내지 않는다');

// ② 한글 이름 검색(공공 API 0건 재현) → 우편번호 안내 + 이름 그대로 등록 버튼
await page.fill('#store-search', '없는가게이름');
await page.waitForTimeout(1200);
const bodyTxt = await page.textContent('#store-search-result');
ok(/동네 이름을 함께 넣어 보세요/.test(bodyTxt), '이름으로 0건이면 동네 이름(지역명) 안내가 뜬다');
ok(/이 이름으로 바로 등록/.test(bodyTxt), '이름 그대로 등록하는 탈출구는 그대로 있다');

// ③ 우편번호 검색이 0건일 때는 "이 이름으로 바로 등록"을 권하지 않는다(우편번호는 이름이 아니다)
await page.fill('#store-search', '99999');
await page.waitForTimeout(1200);
const zipEmpty = await page.textContent('#store-search-result');
ok(/그 우편번호에서 찾지 못했어요/.test(zipEmpty), '없는 우편번호는 전용 안내가 뜬다');
ok(!/이 이름으로 바로 등록/.test(zipEmpty), '우편번호를 가게 이름으로 등록하라고 권하지 않는다');

ok(errors.length === 0, '페이지 예외 없음' + (errors.length ? ' — ' + errors[0] : ''));

await browser.close();
srv.close();
console.log(`\n결과: ${pass} 통과, ${fail} 실패`);
process.exit(fail ? 1 : 0);
