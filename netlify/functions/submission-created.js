// Netlify 가 양식 접수(스팸 아님)를 받을 때마다 자동으로 실행하는 함수입니다.
// 효자점 상담(hyoja-quote) 접수를 구글 시트 스크립트로 넘기고, 스크립트가 시트 저장과 텔레그램 알림을 합니다.
// 예전의 「HTTP POST 알림」과 달리 오류가 나도 연결이 꺼지지 않고, 실패하면 몇 번 다시 보냅니다.
//
// Netlify 환경 변수 (Site configuration → Environment variables)
//   HYOJA_SHEET_URL : 구글 스크립트 웹 앱 주소 + ?key=SECRET값   (예: https://script.google.com/macros/s/…/exec?key=…)
const FORM = 'hyoja-quote';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

exports.handler = async (event) => {
  let payload;
  try { payload = JSON.parse(event.body || '{}').payload || {}; } catch (e) { return { statusCode: 200, body: 'bad body' }; }
  if (payload.form_name !== FORM) return { statusCode: 200, body: 'skip' };

  const url = process.env.HYOJA_SHEET_URL;
  if (!url) { console.error('HYOJA_SHEET_URL 환경 변수가 없습니다'); return { statusCode: 200, body: 'no url' }; }

  const body = JSON.stringify(payload);
  for (let i = 1; i <= 3; i++) {
    try {
      // 구글 스크립트는 응답을 다른 주소로 넘겨(302) 줍니다. fetch 가 따라가서 결과를 읽습니다.
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, redirect: 'follow' });
      const text = (await res.text()).slice(0, 200);
      console.log(`시도 ${i}: ${res.status} ${text}`);
      if (res.ok && /^(ok|dup)$/.test(text.trim())) return { statusCode: 200, body: 'forwarded' };
      if (res.ok && /^(forbidden|other form|spam)$/.test(text.trim())) return { statusCode: 200, body: text.trim() };
    } catch (e) {
      console.error(`시도 ${i} 실패: ${e.message}`);
    }
    if (i < 3) await wait(1500 * i);
  }
  return { statusCode: 200, body: 'failed' };
};
