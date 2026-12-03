// 저장 관리 창 (HTML로 만든 겹침 창): 저장 코드 내보내기 · 불러오기 · 처음부터.
// 게임 캔버스 위에 잠깐 띄운다. 글자 입력·복사가 필요해서 Phaser 대신 HTML을 쓴다.

import { exportCode, importCode, resetSave, save, STAGES } from '../game/campaign';

export function openSaveDialog(onClose: (changed: boolean) => void): void {
  let changed = false;
  const wrap = document.createElement('div');
  wrap.style.cssText =
    'position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;font-family:sans-serif;';
  const box = document.createElement('div');
  box.style.cssText =
    'background:#22262d;color:#eee;border:2px solid #4a90ff;border-radius:10px;padding:18px 20px;width:min(560px,92vw);max-height:90vh;overflow:auto;box-sizing:border-box;';
  const s = save();
  box.innerHTML = `
    <div style="font-size:20px;font-weight:bold;margin-bottom:6px">저장 관리</div>
    <div style="font-size:14px;color:#aab;margin-bottom:14px">진행은 이 브라우저에 자동 저장됩니다. 다른 기기로 옮기려면 저장 코드를 복사해 그 기기에서 붙여 넣으세요.<br>
      지금 진행: 1장 ${s.cleared.length}/${STAGES.length} 스테이지 · 무장 ${s.generals.length}명</div>
    <div style="font-size:15px;margin:8px 0 4px">① 내 저장 코드</div>
    <textarea id="sg-out" readonly style="width:100%;height:70px;font-size:12px;box-sizing:border-box;background:#111;color:#cfe;border:1px solid #555;border-radius:6px"></textarea>
    <button id="sg-copy" style="margin-top:6px">복사</button> <span id="sg-copied" style="font-size:13px;color:#9fe870"></span>
    <div style="font-size:15px;margin:16px 0 4px">② 다른 기기의 저장 코드 붙여 넣기</div>
    <textarea id="sg-in" placeholder="SGL1-로 시작하는 코드" style="width:100%;height:70px;font-size:12px;box-sizing:border-box;background:#111;color:#fff;border:1px solid #555;border-radius:6px"></textarea>
    <button id="sg-load" style="margin-top:6px">불러오기</button> <span id="sg-msg" style="font-size:13px"></span>
    <div style="margin-top:18px;border-top:1px solid #444;padding-top:12px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">
      <button id="sg-reset" style="background:#5a2a2a">처음부터 다시 하기</button>
      <button id="sg-close" style="background:#2f6fd6">닫기</button>
    </div>`;
  for (const b of Array.from(box.querySelectorAll('button'))) {
    (b as HTMLButtonElement).style.cssText += ';font-size:15px;padding:8px 14px;border:0;border-radius:6px;color:#fff;cursor:pointer;min-height:40px;' + (b.style.background ? '' : 'background:#3a3f47;');
  }
  wrap.appendChild(box);
  document.body.appendChild(wrap);

  const $ = <T extends HTMLElement>(id: string) => box.querySelector('#' + id) as T;
  const out = $<HTMLTextAreaElement>('sg-out');
  out.value = exportCode();

  $('sg-copy').onclick = async () => {
    out.select();
    try {
      await navigator.clipboard.writeText(out.value);
      $('sg-copied').textContent = '복사했습니다';
    } catch {
      $('sg-copied').textContent = '글자가 선택되었습니다. 길게 눌러(또는 Ctrl+C) 복사하세요';
    }
  };
  $('sg-load').onclick = () => {
    const ok = importCode($<HTMLTextAreaElement>('sg-in').value);
    const msg = $('sg-msg');
    msg.textContent = ok ? '불러왔습니다!' : '코드가 올바르지 않습니다';
    msg.style.color = ok ? '#9fe870' : '#ff8a80';
    if (ok) {
      changed = true;
      out.value = exportCode();
    }
  };
  let armed = false;
  $('sg-reset').onclick = () => {
    const b = $('sg-reset');
    if (!armed) {
      armed = true;
      b.textContent = '정말 지울까요? 한 번 더 누르면 초기화';
      return;
    }
    resetSave();
    changed = true;
    out.value = exportCode();
    b.textContent = '초기화했습니다';
  };
  const close = () => {
    wrap.remove();
    onClose(changed);
  };
  $('sg-close').onclick = close;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target === wrap) close();
  });
}
