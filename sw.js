// 밥장부 개인용 서비스워커 — 앱 셸 캐시(오프라인 실행) + 홈 화면 설치 지원.
// 데이터는 localStorage에만 있으므로 여기서는 정적 파일만 다룬다.
// 중계 서버 API(다른 출처)는 절대 캐시하지 않고 항상 네트워크로 보낸다.
// 캐시에는 "정상 응답(2xx) + 같은 출처(basic)"만 쓴다 — 배포 중 404가 한 번 나면
// 오프라인 앱이 오류 페이지로 바뀌어 버리는 캐시 오염 사고를 막는다.
// 이 앱의 캐시는 모두 이 접두사로 시작한다. 정리할 때 이 접두사의 옛 판만 지운다 —
// 같은 출처(예: 옛 nulmaru.github.io)에 다른 앱의 캐시가 있어도 건드리지 않는다(beta.60).
const CACHE_PREFIX = 'bapjangbu-staff-';
const CACHE = 'bapjangbu-staff-v15';   // v15: 약관 판 2026-12d — [시작하기]=동의 줄·홈의 약관 줄 (v14: (베타) 꼬리표·관리 화면 앱 정보(버전 1.0.0-beta.14 — 버전의 N과 이 숫자를 같게 올린다) (v13: 문장으로 입력을 선택 기능으로(기본 끔)·잔액 맞추기·홈 화면에 추가 안내 (v12: 관리 화면에 약관·방침 링크 줄, v11: 이름 '밥장부 개인용'·핵심 안내·읽지 못한 기록·예시 목록 제거, v10: 가게 색인 검색 — 본체 beta.61)
// 앱 본체(HTML)는 네트워크를 먼저 기다리되, 느린 망(가게 지하·엘리베이터)에서 하염없이 기다리지 않게
// 3.5초가 지나면 마지막 정상 캐시로 연다. 네트워크 응답이 늦게라도 오면 캐시는 그때 새것으로 바뀐다.
const NAV_TIMEOUT_MS = 3500;
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

// 캐시에 담아도 되는 응답인가 — 정상 상태 + 같은 출처만 허용
function cacheable(res) {
  return !!res && res.ok && res.type === 'basic';
}
function putSafe(request, res) {
  if (!cacheable(res)) return;                      // 404·5xx·불투명(교차출처) 응답은 저장하지 않음
  const copy = res.clone();
  caches.open(CACHE).then(c => c.put(request, copy)).catch(() => { /* 저장 실패는 무시 */ });
}

self.addEventListener('install', e => {
  // addAll은 하나라도 정상 응답이 아니면 실패한다 → 오류 응답이 캐시에 들어가지 않는다
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;   // API 등 외부 요청은 그대로 통과

  // 앱 본체(HTML)는 네트워크 우선 — 새 버전이 바로 반영되고, 오프라인이면 캐시로 실행
  if (e.request.mode === 'navigate' || url.pathname.endsWith('/index.html')) {
    e.respondWith((async () => {
      const cached = await caches.match('./index.html');
      const net = fetch(e.request).then(res => {
        if (cacheable(res)) { putSafe('./index.html', res); return res; }
        // 배포 중 404 등 비정상 응답 — 캐시를 덮어쓰지 말고 마지막 정상 앱을 보여준다
        return cached || res;
      });
      if (!cached) return net;                                   // 캐시가 없으면 네트워크를 끝까지 기다린다
      const slow = new Promise(r => setTimeout(() => r(cached), NAV_TIMEOUT_MS));
      return Promise.race([net.catch(() => cached), slow]);
    })());
    return;
  }

  // 아이콘·매니페스트 등 정적 파일은 캐시 우선
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      putSafe(e.request, res);
      return res;
    }))
  );
});
