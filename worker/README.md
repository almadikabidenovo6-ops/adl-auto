# ИИ-чат ADL AUTO — сервер (Cloudflare Worker)

Виджет `chat-widget.js` на сайте отправляет сообщения сюда, сервер отвечает через Claude.
Когда клиент оставил имя, телефон и данные авто, в чате появляется кнопка
«Отправить заявку в WhatsApp» с готовым текстом (номер берётся из `config.js`).
Meta WhatsApp Business API для этого не нужен. Telegram — необязательное дополнение:
если его настроить, заявка ещё и сама придёт менеджеру в Telegram.
Если сервер не подключён, чат на сайте всё равно работает по готовому сценарию вопросов
и отправляет заявку в WhatsApp.

## Что нужно

1. Аккаунт Cloudflare (бесплатный тариф: 100 000 запросов в день).
2. Ключ Claude API: https://console.anthropic.com → API Keys (оплата по факту использования).
3. (Необязательно) Telegram-бот для заявок:
   - в Telegram напишите @BotFather → `/newbot` → получите токен;
   - напишите своему боту любое сообщение (или добавьте его в группу менеджеров);
   - откройте `https://api.telegram.org/bot<ТОКЕН>/getUpdates` и возьмите `chat.id`.

## Запуск

```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
# необязательно, только если нужен Telegram:
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
npx wrangler deploy
```

После деплоя Wrangler покажет адрес вида `https://adl-auto-chat.<имя>.workers.dev`.
Впишите его в `config.js` в поле `chatApi` и опубликуйте сайт.

## Настройки (`wrangler.toml`)

- `ALLOWED_ORIGIN` — адрес сайта, с которого разрешён чат (через запятую, если несколько).
- `MODEL` — модель Claude. По умолчанию `claude-opus-5-5` (лучшее качество).
  `claude-haiku-5-5` примерно в 40 раз дешевле и обычно справляется с консультацией.

Текст и правила консультанта — в `src/prompt.ts`.

## Проверка

```bash
npm run check      # проверка типов
npx wrangler dev   # локальный сервер на http://localhost:8787
```
