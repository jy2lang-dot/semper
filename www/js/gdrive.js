// 시험: 구글 로그인이 되는지, 앱 전용 숨은 폴더에 쓰고 읽을 수 있는지, 로그인이 얼마나 자주 풀리는지 본다.
import * as db from './db.js';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'; let token, until = 0;
const gsi = () => window.google?.accounts?.oauth2 ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('구글에 연결하지 못했습니다. 인터넷을 확인하십시오.')); }; document.head.append(s); });
export const ready = () => gsi();
export function login(id) {
  return new Promise((ok, no) => google.accounts.oauth2.initTokenClient({client_id: id, scope: SCOPE, prompt: '',
    callback: r => { if (r.error) return no(new Error('구글이 거절했습니다: ' + (r.error_description || r.error))); if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return no(new Error('숨은 폴더 사용에 동의해야 합니다. 다시 눌러 체크 표시를 켜 주십시오.')); token = r.access_token; until = Date.now() + r.expires_in * 1000; ok(); },
    error_callback: e => no(new Error(e.type === 'popup_closed' ? '로그인 창이 닫혔습니다.' : e.type === 'popup_failed_to_open' ? '로그인 창이 막혔습니다. 팝업을 허용하십시오.' : '로그인하지 못했습니다: ' + e.type))}).requestAccessToken());
}
export const valid = () => token && Date.now() < until - 60000;
async function api(path, o = {}) { const r = await fetch('https://www.googleapis.com/' + path, {...o, headers: {Authorization: 'Bearer ' + token, ...o.headers}}); if (!r.ok) throw new Error(`드라이브가 ${r.status} 오류를 냈습니다. ${((await r.json().catch(() => 0))?.error?.message) || ''}`); return r.status === 204 ? null : r.json(); }
export const list = async () => (await api(`drive/v3/files?spaces=appDataFolder&pageSize=100&orderBy=createdTime desc&q=${encodeURIComponent("name='semper-test.json'")}&fields=files(id,createdTime,description)`)).files;
export async function mark(device) {
  const b = 'semper' + Math.random().toString(36).slice(2), meta = {name: 'semper-test.json', parents: ['appDataFolder'], description: device};
  await api('upload/drive/v3/files?uploadType=multipart', {method: 'POST', headers: {'Content-Type': 'multipart/related; boundary=' + b}, body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n{}\r\n--${b}--`});
}
export async function clear() { for (const f of await list()) await api('drive/v3/files/' + f.id, {method: 'DELETE'}); }
export const log = async t => { const l = await db.kv('glog', []); l.unshift({t, at: Date.now()}); await db.setKv('glog', l.slice(0, 30)); };
