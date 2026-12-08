/*
  Настройки сайта ADL AUTO.
  whatsapp — номер, на который приходят заявки.
  Только цифры, с кодом страны, без "+" и пробелов. Пример: 77001234567
*/
window.ADL_CONFIG = {
  whatsapp: '77012652039',
  instagram: 'adl.arenda_astana',
  // Адрес сервера ИИ-чата (Cloudflare Worker), например 'https://adl-auto-chat.<имя>.workers.dev'.
  // Пока пусто — чат работает по готовому сценарию вопросов без ИИ.
  chatApi: ''
};

/* Открывает WhatsApp с готовым текстом заявки. Возвращает true, если номер настроен. */
window.adlSendWhatsApp = function (text) {
  var num = String((window.ADL_CONFIG || {}).whatsapp || '').replace(/\D/g, '');
  if (!num) {
    alert('Номер WhatsApp для заявок ещё не указан.\nОткройте файл config.js и впишите номер в поле whatsapp.');
    return false;
  }
  window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
  return true;
};
