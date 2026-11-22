// 실행: node harness/storeidx.e2e.mjs        (다른 사본: STAFF_ROOT=<폴더> node harness/storeidx.e2e.mjs)
//   Playwright는 이 리포에 없다 — 본체 리포(Prepaid_PWA)의 node_modules를 그대로 쓴다.
// 가게 색인(본체 beta.61, https://app.bapjangbu.com/storeidx/…)으로 음식점 찾기:
//   색인 '있음'(목 meta·구 파일)과 '없음'(404·형식 다름·구 파일 404) 두 조건, 지역 키 맞추기(서울 구·일반구가 있는 시·세종·광주·동명 구).
// 외부 요청은 전부 끊고(127.0.0.1 밖), 색인·중계 서버는 목으로만 받는다.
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
    res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
    res.end(body);
  } catch (_) { res.writeHead(404); res.end('nf'); }
});
await new Promise(r => srv.listen(0, r));
const base = 'http://127.0.0.1:' + srv.address().port + '/';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('✅ ' + m); } else { fail++; console.log('❌ ' + m); } };

const R_YUK = '3040000-101-2017-00034';
const FILES = {
  'seoul/05.json': { v: 1, rows: [
    ['R-MAN', '만계옥닭갈비', '서울특별시 광진구 아차산로 2', '서울특별시 광진구 화양동 2', '05000'],
    [R_YUK, '육회바른연어 구의역점', '서울특별시 광진구 자양로 1 (구의동)', '서울특별시 광진구 구의동 1-1', '05021'],
    ['R-YUK2', '육회(지존)', '서울특별시 광진구 능동로 3', '서울특별시 광진구 군자동 3', '05001']] },
  'gyeonggi/01.json': { v: 1, rows: [['G1', '고양국밥 덕양점', '경기도 고양시 덕양구 1', '경기도 고양시 덕양구 행신동 1', '10500']] },
  'gyeonggi/02.json': { v: 1, rows: [['G2', '고양국밥 일산점', '경기도 고양시 일산동구 2', '경기도 고양시 일산동구 장항동 2', '10400']] },
  'gyeonggi/03.json': { v: 1, rows: [['G3', '고양국밥 서구점', '경기도 고양시 일산서구 3', '경기도 고양시 일산서구 대화동 3', '10300']] },
  'sejong/00.json': { v: 1, rows: [['S1', '세종한식', '세종특별자치시 한누리대로 1', '세종특별자치시 나성동 1', '30100']] },
  'jeonnam-gwangju/05.json': { v: 1, rows: [['J1', '남구떡갈비', '광주광역시 남구 봉선로 1', '광주광역시 남구 봉선동 1', '61600']] },
};
const META = { v: 1, built: '2026-11-22', total: 7, regions: {
  '서울특별시': { '광진구': { f: 'seoul/05.json', n: 3 }, '중구': { f: 'seoul/23.json', n: 1 } },
  '경기도': { '고양시 덕양구': { f: 'gyeonggi/01.json', n: 1 }, '고양시 일산동구': { f: 'gyeonggi/02.json', n: 1 }, '고양시 일산서구': { f: 'gyeonggi/03.json', n: 1 } },
  '세종특별자치시': { '세종특별자치시': { f: 'sejong/00.json', n: 1 } },
  '전남광주통합특별시': { '남구': { f: 'jeonnam-gwangju/05.json', n: 1 } } } };

const browser = await chromium.launch();
const errorsAll = [];
// mode: 'on' | 'off'(meta 404) | 'bad'(meta v:2) | 'file404'
async function mkPage(region, mode) {
  const ctx = await browser.newContext();
  const calls = [];
  await ctx.route(u => !/^http:\/\/127\.0\.0\.1[:/]/.test(String(u)), route => route.abort());
  await ctx.route('https://app.bapjangbu.com/storeidx/**', route => {
    const path = route.request().url().split('/storeidx/')[1];
    calls.push({ key: 'storeidx', path });
    const H = { 'Access-Control-Allow-Origin': '*' };
    if (mode === 'off') return route.fulfill({ status: 404, headers: H, body: '' });
    if (path === 'meta.json') return route.fulfill({ status: 200, contentType: 'application/json', headers: H, body: JSON.stringify(mode === 'bad' ? { ...META, v: 2 } : META) });
    if (mode === 'file404' || !FILES[path]) return route.fulfill({ status: 404, headers: H, body: '' });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: H, body: JSON.stringify(FILES[path]) });
  });
  await ctx.route('**/api/registered-list**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"restaurants":[]}' }));
  await ctx.route('**/api/restaurants**', route => {
    const u = new URL(route.request().url());
    const q = u.searchParams.get('q') || '';
    calls.push({ key: 'restaurants', q });
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(q ? [{ restaurant_id: 'OLD1', name: q + ' 예전방식', address: '서울특별시 광진구 테스트로 1', status: '영업/정상' }] : []) });
  });
  await ctx.addInitScript(r => {
    if (!localStorage.getItem('bapjangbu_staff_v1')) localStorage.setItem('bapjangbu_staff_v1', JSON.stringify({ settings: { region: r }, stores: [], transactions: [] }));
  }, region);
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', e => { page.errs.push(String(e)); errorsAll.push(String(e)); });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(() => openStoreModal());
  await page.waitForSelector('#modal-store.show');
  page.calls = calls;
  return page;
}
async function search(page, q, wait) {
  const n0 = page.calls.length;
  await page.fill('#store-search', q);
  await page.waitForTimeout(wait || 1000);
  const c = page.calls.slice(n0);
  return {
    old: c.filter(x => x.key === 'restaurants').length,
    idx: c.filter(x => x.key === 'storeidx').map(x => x.path),
    names: await page.$$eval('#store-search-result .sr-item b', els => els.map(e => e.textContent)),
  };
}
const txt = (page, sel) => page.$eval(sel, e => e.innerText).catch(() => '');

// S1 색인 있음(서울 광진구): 이름(띄어쓰기·괄호 무시)으로 찾고, 공공데이터 실시간 검색은 부르지 않는다. 탭하면 관리번호까지 등록.
{
  const page = await mkPage('서울 광진구', 'on');
  let s = await search(page, '육회 바른');
  ok(s.old === 0 && s.idx.join() === 'meta.json,seoul/05.json', '색인에서 찾는다(공공데이터 검색 안 부름) ' + JSON.stringify({ old: s.old, idx: s.idx }));
  ok(s.names.length === 1 && s.names[0] === '육회바른연어 구의역점', '띄어쓰기를 무시하고 이름으로 찾는다 ' + JSON.stringify(s.names));
  const addr = await txt(page, '#store-search-result .sr-item .sr-addr');
  const dong = await txt(page, '#store-search-result .sr-item .sr-dong');
  ok(/자양로/.test(addr) && dong === '구의동', '결과 행: 도로명 주소 + 동(지번 주소에서) ' + JSON.stringify({ addr, dong }));
  ok(!!(await page.$('#store-search-result .sr-item .sr-map')), '지도 링크도 그대로');
  s = await search(page, '만계옥');
  ok(s.old === 0 && s.idx.length === 0 && s.names.join() === '만계옥닭갈비', '같은 구 두 번째 검색은 파일을 다시 받지 않는다(메모리) ' + JSON.stringify(s));
  s = await search(page, '구의동 육회');
  ok(s.old === 0 && s.names.join() === '육회바른연어 구의역점', '동 이름은 주소로 거른다(구의동 육회 → 군자동 가게 제외) ' + JSON.stringify(s.names));
  s = await search(page, '육회');
  await page.click('#store-search-result .sr-item:has-text("육회바른연어")', { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(300);
  const db = await page.evaluate(() => JSON.parse(localStorage.getItem('bapjangbu_staff_v1')));
  const st = (db.stores || []).find(x => x.name === '육회바른연어 구의역점');
  ok(!!st && st.restaurantId === R_YUK && st.dong === '구의동', '색인 결과를 탭하면 관리번호까지 등록 ' + JSON.stringify(st));
  ok(page.errs.length === 0, '페이지 오류 0 ' + page.errs.join('|'));
  await page.context().close();
}
// S2 색인에서 0건: 지역·이름을 짚어 말하고 기준일, 공공데이터로 저절로 넘어가지 않음 → 버튼으로만. "이 이름으로 바로 등록"은 그대로.
{
  const page = await mkPage('서울 광진구', 'on');
  const s = await search(page, '없는가게');
  const em = await txt(page, '#sr-idx-empty'), bd = await txt(page, '#sr-idx-built');
  ok(s.old === 0 && em === "『광진구』에서 '없는가게' 이름의 영업 중인 가게를 찾지 못했어요. 이름을 줄여 보거나(예: '육회바른연어 구의역점' → '육회'), 아래 버튼으로 이름만 등록해도 기록은 그대로 됩니다." && bd === '2026-11-22 기준 공공데이터',
    '0건 안내·기준일·자동 전환 없음 ' + JSON.stringify({ old: s.old, em, bd }));
  const quick = await txt(page, '#store-search-result .sr-quick-add');
  ok(quick === '「없는가게」 이 이름으로 바로 등록', '"이 이름으로 바로 등록" 탈출구 유지 ' + JSON.stringify(quick));
  const n0 = page.calls.length;
  await page.click('#btn-sr-idx-old', { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(800);
  const c = page.calls.slice(n0);
  const names = await page.$$eval('#store-search-result .sr-item b', els => els.map(e => e.textContent));
  ok(c.some(x => x.key === 'restaurants' && x.q === '없는가게') && names.includes('없는가게 예전방식'), '[공공데이터에서 다시 찾기] → 지금 방식 ' + JSON.stringify({ c, names }));
  await page.context().close();
}
// S3 색인 못 씀(404 · 형식 다름 · 구 파일 404) → 지금 방식 그대로
for (const mode of ['off', 'bad', 'file404']) {
  const page = await mkPage('서울 광진구', mode);
  const s = await search(page, '육회');
  ok(s.old === 1 && s.names.includes('육회 예전방식') && page.errs.length === 0, '색인 ' + mode + ' → 지금 방식 ' + JSON.stringify(s));
  await page.context().close();
}
// S4 지역의 시·도를 확정할 수 없으면(동명 구 '중구'만) 지금 방식 — 색인 파일을 받지 않는다 / 색인에 없는 지역(경기 구리시)도 지금 방식
for (const region of ['중구', '경기 구리시']) {
  const page = await mkPage(region, 'on');
  const s = await search(page, '육회');
  ok(s.old === 1 && !s.idx.some(p => p !== 'meta.json'), '지역 「' + region + '」 → 지금 방식(구 파일 안 받음) ' + JSON.stringify(s));
  await page.context().close();
}
// S5 키 맞추기: 일반구가 있는 시(경기 고양시 → 세 구 파일) · 세종(시·군·구 없음) · 광주 남구(합쳐진 시·도 이름) · 우편번호 검색은 지금 방식
{
  const cases = [['경기 고양시', '고양국밥', ['meta.json', 'gyeonggi/01.json', 'gyeonggi/02.json', 'gyeonggi/03.json'], 3],
    ['경기 고양시 일산동구', '고양국밥', ['meta.json', 'gyeonggi/02.json'], 1],
    ['세종', '세종한식', ['meta.json', 'sejong/00.json'], 1],
    ['광주 남구', '떡갈비', ['meta.json', 'jeonnam-gwangju/05.json'], 1]];
  for (const [region, q, files, n] of cases) {
    const page = await mkPage(region, 'on');
    const s = await search(page, q);
    ok(s.old === 0 && s.idx.join() === files.join() && s.names.length === n, '지역 「' + region + '」 ' + JSON.stringify(s));
    await page.context().close();
  }
  const page = await mkPage('서울 광진구', 'on');
  const s = await search(page, '05021');
  ok(s.old === 1 && s.idx.length === 0, '우편번호 5자리 검색은 지금 방식 ' + JSON.stringify(s));
  await page.context().close();
}
// S6 색인 파일은 서비스워커 프리캐시에 넣지 않는다
{
  const sw = readFileSync(ROOT + '/sw.js', 'utf8');
  ok(!/storeidx/.test(sw) && /'bapjangbu-staff-v(\d+)'/.test(sw) && +sw.match(/'bapjangbu-staff-v(\d+)'/)[1] >= 10, '캐시 이름을 v10 이상으로 올렸고 색인은 프리캐시하지 않는다');
  const html = readFileSync(ROOT + '/index.html', 'utf8');
  const csp = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  ok(/connect-src[^;]*https:\/\/app\.bapjangbu\.com/.test(csp), 'CSP connect-src에 app.bapjangbu.com');
}
ok(errorsAll.length === 0, '전 과정 페이지 오류 0 ' + errorsAll.slice(0, 3).join('|'));
console.log(`\n결과: ${pass} 통과, ${fail} 실패`);
await browser.close(); srv.close();
process.exit(fail ? 1 : 0);
