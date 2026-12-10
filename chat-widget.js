/*
  ADL AUTO — ИИ-консультант (виджет чата).
  Подключение: <script src="config.js"></script><script src="chat-widget.js" defer></script>
  Если в config.js указан chatApi — отвечает ИИ (Claude через Cloudflare Worker).
  Если не указан или сервер недоступен — работает по готовому сценарию вопросов.
*/
(() => {
  if (window.__adlChat) return;
  window.__adlChat = true;

  const CFG = window.ADL_CONFIG || {};
  const API = String(CFG.chatApi || '').replace(/\/$/, '');
  const KEY = 'adl-chat-v1';
  const GREETING = 'Здравствуйте! Я ИИ-консультант ADL AUTO. Помогу продать ваш автомобиль — даже если он в кредите — и подскажу, как выйти из кредита без потерь. Что вас интересует?';
  const QUICK = ['Хочу продать авто', 'Не тяну платежи по автокредиту', 'Хочу купить авто в рассрочку'];

  /* ---------- стили ---------- */
  const css = `
  .adlc-btn{position:fixed;right:20px;bottom:20px;z-index:50;display:flex;align-items:center;gap:10px;padding:14px 18px;border-radius:99px;background:#fff;color:#000;font:600 15px/1 Manrope,system-ui,sans-serif;border:0;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.45);transition:transform .3s cubic-bezier(.22,.8,.2,1)}
  .adlc-btn:hover{transform:translateY(-2px)}
  .adlc-btn i{width:8px;height:8px;border-radius:50%;background:#19c37d;box-shadow:0 0 0 4px rgba(25,195,125,.2)}
  .adlc-btn.hide{transform:scale(.6);opacity:0;pointer-events:none}
  .adlc{position:fixed;right:20px;bottom:20px;z-index:51;width:min(380px,calc(100vw - 24px));height:min(600px,calc(100svh - 40px));display:flex;flex-direction:column;background:#0d0d0d;color:#f5f5f5;border:1px solid #363636;border-radius:20px;overflow:hidden;font:15px/1.45 Manrope,system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.6);opacity:0;transform:translateY(20px) scale(.97);pointer-events:none;transition:opacity .3s,transform .35s cubic-bezier(.22,.8,.2,1)}
  .adlc.open{opacity:1;transform:none;pointer-events:auto}
  .adlc-h{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid #232323}
  .adlc-h b{font-family:Unbounded,system-ui,sans-serif;font-weight:600;font-size:13px;letter-spacing:.04em}
  .adlc-h small{display:block;color:#7d7d7d;font-size:12px}
  .adlc-h button{margin-left:auto;width:32px;height:32px;border-radius:50%;border:1px solid #363636;background:none;color:#b5b5b5;font-size:18px;cursor:pointer}
  .adlc-m{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px}
  .adlc-m .b{max-width:85%;padding:10px 14px;border-radius:16px;white-space:pre-wrap;word-wrap:break-word}
  .adlc-m .bot{background:#1a1a1a;border-bottom-left-radius:4px;align-self:flex-start}
  .adlc-m .me{background:#fff;color:#000;border-bottom-right-radius:4px;align-self:flex-end}
  .adlc-m .typing{color:#7d7d7d;font-style:italic}
  .adlc-q{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px 10px}
  .adlc-q button,.adlc-wa{border:1px solid #363636;background:none;color:#f5f5f5;border-radius:99px;padding:8px 12px;font:inherit;font-size:13px;cursor:pointer}
  .adlc-q button:hover{border-color:#fff}
  .adlc-wa{align-self:flex-start;background:#19c37d;border-color:#19c37d;color:#000;font-weight:600}
  .adlc-f{display:flex;gap:8px;padding:12px;border-top:1px solid #232323}
  .adlc-f textarea{flex:1;resize:none;height:44px;max-height:120px;padding:11px 14px;border-radius:14px;border:1px solid #363636;background:#000;color:#f5f5f5;font:inherit;outline:none}
  .adlc-f textarea:focus{border-color:#fff}
  .adlc-f button{width:44px;border-radius:14px;border:0;background:#fff;color:#000;font-size:18px;cursor:pointer}
  .adlc-f button:disabled{opacity:.4;cursor:default}
  .adlc-n{padding:0 16px 10px;color:#7d7d7d;font-size:11px}
  @media (max-width:600px){.adlc{right:12px;bottom:12px}.adlc-btn{right:12px;bottom:12px}}`;
  const st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  /* ---------- разметка ---------- */
  const btn = document.createElement('button');
  btn.className = 'adlc-btn';
  btn.innerHTML = '<i></i>ИИ-консультант';
  const box = document.createElement('section');
  box.className = 'adlc';
  box.setAttribute('aria-label', 'Чат с ИИ-консультантом ADL AUTO');
  box.innerHTML = `
    <div class="adlc-h"><div><b>ADL AUTO</b><small>ИИ-консультант · отвечает сразу</small></div><button aria-label="Закрыть">×</button></div>
    <div class="adlc-m" role="log" aria-live="polite"></div>
    <div class="adlc-q"></div>
    <form class="adlc-f"><textarea rows="1" placeholder="Напишите сообщение…" aria-label="Сообщение"></textarea><button aria-label="Отправить">↑</button></form>
    <div class="adlc-n">Ответы ИИ предварительные. Точную оценку делает менеджер.</div>`;
  document.body.append(btn, box);

  const $m = box.querySelector('.adlc-m'), $q = box.querySelector('.adlc-q'),
    $f = box.querySelector('form'), $t = box.querySelector('textarea'), $s = $f.querySelector('button');

  /* ---------- состояние ---------- */
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || null; } catch { return null; } };
  const S = load() || { log: [{ who: 'bot', text: GREETING }], history: [], offline: !API, step: 0, data: {}, lead: null };
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(S)); } catch { S.history = []; } };

  function bubble(who, text) {
    const d = document.createElement('div');
    d.className = 'b ' + who;
    d.textContent = text;
    $m.appendChild(d);
    $m.scrollTop = $m.scrollHeight;
    return d;
  }
  function waButton(lead) {
    const b = document.createElement('button');
    b.className = 'adlc-wa';
    b.textContent = 'Отправить заявку в WhatsApp';
    b.onclick = () => window.adlSendWhatsApp && window.adlSendWhatsApp(lead);
    $m.appendChild(b);
    $m.scrollTop = $m.scrollHeight;
  }
  function quick(list) {
    $q.innerHTML = '';
    (list || []).forEach(t => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t;
      b.onclick = () => send(t);
      $q.appendChild(b);
    });
  }
  function render() {
    $m.innerHTML = '';
    S.log.forEach(x => bubble(x.who, x.text));
    if (S.lead) waButton(S.lead);
    quick(S.log.length === 1 ? QUICK : S.offline ? (FLOW[S.step] || {}).quick : null);
  }
  const say = (who, text) => { S.log.push({ who, text }); bubble(who, text); save(); };

  /* ---------- сценарий без ИИ (запасной) ---------- */
  const FLOW = [
    { k: 'scenario', q: null },
    { k: 'car', q: 'Какая у вас машина? Марка, модель и год выпуска.' },
    { k: 'mileage', q: 'Какой пробег? Можно примерно.' },
    { k: 'body', q: 'Как состояние кузова: были ли ДТП, покраски, вмятины?', quick: ['Без ДТП, не крашена', 'Есть мелкие дефекты', 'Было ДТП'] },
    { k: 'credit', q: 'Если авто в кредите: какой банк, ежемесячный платёж и сколько месяцев осталось платить?', quick: ['Авто без кредита'], when: d => !/купить|сатып ал|алғым/i.test(d.scenario || '') },
    { k: 'want', q: 'Из какого вы города?' },
    { k: 'name', q: 'Как к вам обращаться?' },
    { k: 'phone', q: 'Оставьте номер телефона, менеджер перезвонит и посчитает точную сумму.' }
  ];
  const LBL = { scenario: 'Запрос', car: 'Авто', mileage: 'Пробег', body: 'Кузов', credit: 'Кредит', want: 'Город', name: 'Имя', phone: 'Телефон' };
  function offlineReply(text) {
    const cur = FLOW[S.step];
    if (cur) S.data[cur.k] = text;
    if (cur && cur.k === 'phone' && (text.match(/\d/g) || []).length < 10) {
      return say('bot', 'Похоже, в номере не хватает цифр. Напишите номер полностью, например +7 701 123 45 67.');
    }
    if (cur && cur.k === 'scenario' && /кредит|не тяну|платеж|платёж|несие|төлей алмай/i.test(text)) {
      say('bot', 'Понимаю, ситуация неприятная. Вместо просрочек и испорченной кредитной истории мы найдём нового покупателя: вы получите первоначальный взнос, а остаток он будет платить по графику, в рассрочку без банка. Всё по договору с юристом.');
    }
    do { S.step++; } while (FLOW[S.step] && FLOW[S.step].when && !FLOW[S.step].when(S.data));
    const next = FLOW[S.step];
    if (next) { say('bot', next.q); quick(next.quick); return; }
    S.lead = 'Здравствуйте! Заявка из чата на сайте ADL AUTO.\n\n' +
      FLOW.filter(f => S.data[f.k]).map(f => `${LBL[f.k]}: ${S.data[f.k]}`).join('\n');
    say('bot', 'Спасибо! Заявка готова. Нажмите кнопку ниже, чтобы отправить её менеджеру в WhatsApp. Фото авто (снаружи, салон, пробег) можно прислать там же.');
    waButton(S.lead);
    quick(null);
    save();
  }

  /* ---------- ИИ-режим ---------- */
  let busy = false;
  async function send(raw) {
    const text = String(raw || '').trim();
    if (!text || busy) return;
    $t.value = '';
    quick(null);
    say('me', text);
    if (S.offline) return offlineReply(text);

    busy = true; $s.disabled = true;
    const typing = bubble('bot typing', 'печатает…');
    try {
      const r = await fetch(API + '/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ history: S.history, text })
      });
      const data = await r.json().catch(() => ({}));
      typing.remove();
      if (!r.ok || !data.reply) throw new Error(data.error || 'http ' + r.status);
      S.history = data.history || [];
      say('bot', data.reply);
      if (data.lead && !S.lead) { S.lead = data.lead; if (!data.leadDelivered) waButton(S.lead); save(); }
    } catch (e) {
      typing.remove();
      console.warn('[ADL chat]', e);
      S.offline = true; S.step = 0; S.data = {};
      say('bot', 'ИИ сейчас перегружен, задам пару вопросов сам, чтобы передать заявку менеджеру.');
      offlineReply(text);
    } finally {
      busy = false; $s.disabled = false; save();
    }
  }

  /* ---------- события ---------- */
  const open = () => { box.classList.add('open'); btn.classList.add('hide'); setTimeout(() => $t.focus(), 200); };
  const close = () => { box.classList.remove('open'); btn.classList.remove('hide'); };
  btn.onclick = open;
  box.querySelector('.adlc-h button').onclick = close;
  $f.onsubmit = e => { e.preventDefault(); send($t.value); };
  $t.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send($t.value); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  if (/[?&]chat=1/.test(location.search)) open();
  render();
})();
