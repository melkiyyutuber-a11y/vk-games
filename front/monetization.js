// Реклама и покупки.
// В Android-приложении сюда подключается нативный мост window.NativeBridge
// (Яндекс Реклама — ролики за награду, RuStore Billing — покупки).
// Пока моста нет — работает тестовый режим: имитация ролика и тестовые покупки.
const Monetization = (() => {
  const native = () => window.NativeBridge;
  const pending = {};
  let seq = 0;

  // Нативная сторона вызывает это по окончании ролика / покупки
  window.onNativeResult = (id, ok, unavailable) => {
    const cb = pending[id];
    delete pending[id];
    if (unavailable) return UI.toast('Ролик ещё не загрузился — попробуйте через минуту');
    if (cb) cb(!!ok);
  };

  function viaNative(method, arg, cb) {
    const id = 'r' + (++seq);
    pending[id] = cb;
    native()[method](id, arg || '');
  }

  /** Показать ролик за награду. cb(true) — досмотрел. */
  function showRewarded(placement, cb) {
    if (native() && native().hasAds && native().hasAds()) return viaNative('showRewarded', placement, cb);
    fakeAd(cb);
  }

  /** Купить товар из SHOP. cb(true) — оплачено. */
  function buy(item, cb) {
    if (native() && native().hasBilling && native().hasBilling()) return viaNative('buy', item.id, cb);
    UI.confirm(
      'Тестовая покупка',
      `«${item.title}» за ${item.price}.<br><br>Оплата через RuStore подключится в релизной версии. ` +
      'Сейчас — тестовый режим: товар начислится бесплатно.',
      'Начислить (тест)', () => cb(true), () => cb(false),
    );
  }

  function fakeAd(cb) {
    let left = 5;
    UI.sheet(`<h2>Реклама</h2>
      <div class="adbox"><div>Здесь будет рекламный ролик<br><span class="muted" style="color:#aaa">(Яндекс Реклама)</span></div>
      <b id="ad-left">${left}</b></div>
      <div class="btns"><button class="btn ghost" id="ad-skip">Закрыть без награды</button></div>`, { lock: true });
    let done = false;
    const finish = (ok) => { if (done) return; done = true; clearInterval(t); UI.close(); cb(ok); };
    document.getElementById('ad-skip').onclick = () => finish(false);
    const t = setInterval(() => {
      left--;
      const el = document.getElementById('ad-left');
      if (el) el.textContent = left;
      if (left <= 0) finish(true);
    }, 1000);
  }

  const hasAds = () => !!(native() && native().hasAds && native().hasAds());
  const hasBilling = () => !!(native() && native().hasBilling && native().hasBilling());
  return { showRewarded, buy, hasAds, hasBilling };
})();
