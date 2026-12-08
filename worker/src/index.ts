// ADL AUTO — сервер ИИ-чата (Cloudflare Worker).
// Принимает сообщения из виджета на сайте, отвечает через Claude и
// отправляет готовую заявку менеджеру в Telegram.

import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "./prompt";

interface Env {
  ANTHROPIC_API_KEY: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  ALLOWED_ORIGIN?: string;
  MODEL?: string;
}

type Msg = Anthropic.Beta.BetaMessageParam;

const MAX_HISTORY = 60; // сообщений в истории
const MAX_BODY = 300_000; // байт в запросе
const MAX_TEXT = 2_000; // символов в одном сообщении клиента
const MAX_STEPS = 4; // шагов «ответ → инструмент → ответ» за один запрос

const nullable = (type: "string" | "integer", description: string) => ({
  type: [type, "null"],
  description,
});

const LEAD_TOOL: Anthropic.Beta.BetaTool = {
  name: "submit_lead",
  description:
    "Передать заявку клиента менеджеру ADL AUTO. Вызывай, когда известны имя, телефон и автомобиль. Неизвестные поля — null.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      scenario: {
        type: "string",
        enum: ["сдать кредитное авто", "продать авто без кредита", "купить в рассрочку", "другое"],
        description: "Что хочет клиент",
      },
      name: { type: "string", description: "Имя клиента" },
      phone: { type: "string", description: "Телефон клиента" },
      city: nullable("string", "Город"),
      car: { type: "string", description: "Марка и модель" },
      year: nullable("integer", "Год выпуска"),
      mileage_km: nullable("integer", "Пробег, км"),
      body_condition: nullable("string", "Состояние кузова: ДТП, покраски, вмятины, ржавчина"),
      bank: nullable("string", "Банк, где кредит"),
      monthly_payment_kzt: nullable("integer", "Ежемесячный платёж, тенге"),
      months_paid: nullable("integer", "Сколько месяцев уже оплачено"),
      months_left: nullable("integer", "Сколько месяцев осталось"),
      debt_left_kzt: nullable("integer", "Остаток долга, тенге"),
      down_payment_kzt: nullable("integer", "Первоначальный взнос при покупке, тенге"),
      desired_amount_kzt: nullable("integer", "Какую сумму хочет получить, тенге"),
      notes: nullable("string", "Прочее важное из разговора"),
    },
    required: [
      "scenario", "name", "phone", "city", "car", "year", "mileage_km", "body_condition", "bank",
      "monthly_payment_kzt", "months_paid", "months_left", "debt_left_kzt", "down_payment_kzt",
      "desired_amount_kzt", "notes",
    ],
    additionalProperties: false,
  },
};

type Lead = Record<string, string | number | null>;

const LABELS: Record<string, string> = {
  scenario: "Сценарий", name: "Имя", phone: "Телефон", city: "Город", car: "Авто", year: "Год",
  mileage_km: "Пробег, км", body_condition: "Кузов", bank: "Банк", monthly_payment_kzt: "Платёж, ₸/мес",
  months_paid: "Оплачено, мес", months_left: "Осталось, мес", debt_left_kzt: "Остаток долга, ₸",
  down_payment_kzt: "Первоначальный взнос, ₸", desired_amount_kzt: "Хочет получить, ₸", notes: "Заметки",
};

export function leadText(lead: Lead): string {
  const rows = Object.entries(LABELS)
    .filter(([k]) => lead[k] !== null && lead[k] !== undefined && lead[k] !== "")
    .map(([k, label]) => `${label}: ${typeof lead[k] === "number" ? Number(lead[k]).toLocaleString("ru-RU") : lead[k]}`);
  return "Заявка из ИИ-чата ADL AUTO\n\n" + rows.join("\n");
}

async function sendTelegram(env: Env, text: string): Promise<boolean> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
  });
  return res.ok;
}

function cors(env: Env, origin: string | null): Record<string, string> {
  const allowed = env.ALLOWED_ORIGIN || "*";
  const ok = allowed === "*" || allowed.split(",").map((s) => s.trim()).includes(origin || "");
  return {
    "access-control-allow-origin": allowed === "*" ? "*" : ok ? origin! : "null",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "origin",
  };
}

function json(data: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function validHistory(h: unknown): h is Msg[] {
  if (!Array.isArray(h) || h.length > MAX_HISTORY) return false;
  return h.every(
    (m) => m && typeof m === "object" && (m.role === "user" || m.role === "assistant") &&
      (typeof m.content === "string" || Array.isArray(m.content)),
  );
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(env, req.headers.get("origin"));
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (req.method !== "POST" || new URL(req.url).pathname !== "/chat") {
      return json({ error: "not_found" }, 404, h);
    }
    if (h["access-control-allow-origin"] === "null") return json({ error: "forbidden_origin" }, 403, h);

    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: "too_large" }, 413, h);

    let body: { history?: unknown; text?: unknown };
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "bad_json" }, 400, h);
    }
    const history = body.history ?? [];
    const text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_TEXT) : "";
    if (!text || !validHistory(history)) return json({ error: "bad_request" }, 400, h);
    if (history.length && history[history.length - 1].role !== "assistant") {
      return json({ error: "bad_request" }, 400, h);
    }

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const messages: Msg[] = [...history, { role: "user", content: text }];
    let lead: Lead | null = null;
    let leadDelivered = false;

    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const response = await client.beta.messages.create({
          model: env.MODEL || "claude-opus-5-5",
          max_tokens: 4000,
          output_config: { effort: "low" },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          cache_control: { type: "ephemeral" },
          system: SYSTEM_PROMPT,
          tools: [LEAD_TOOL],
          messages,
        });

        if (response.stop_reason === "refusal") {
          return json(
            { reply: "Извините, с этим я помочь не могу. Давайте вернёмся к вашему автомобилю.", history, lead: null },
            200, h,
          );
        }

        messages.push({ role: "assistant", content: response.content });

        if (response.stop_reason !== "tool_use") {
          const reply = response.content
            .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
            .map((b) => b.text)
            .join("\n")
            .trim();
          return json({ reply, history: messages, lead: lead ? leadText(lead) : null, leadDelivered }, 200, h);
        }

        const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
        for (const block of response.content) {
          if (block.type !== "tool_use") continue;
          if (block.name !== "submit_lead") {
            results.push({ type: "tool_result", tool_use_id: block.id, content: "Неизвестный инструмент", is_error: true });
            continue;
          }
          lead = block.input as Lead;
          leadDelivered = await sendTelegram(env, leadText(lead)).catch(() => false);
          results.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: leadDelivered
              ? "Заявка передана менеджеру."
              : "Заявка сохранена; клиенту будет показана кнопка отправки в WhatsApp.",
          });
        }
        messages.push({ role: "user", content: results });
      }
      return json({ reply: "Секунду, передаю вас менеджеру.", history: messages, lead: lead ? leadText(lead) : null, leadDelivered }, 200, h);
    } catch (err) {
      if (err instanceof Anthropic.RateLimitError) return json({ error: "busy" }, 429, h);
      if (err instanceof Anthropic.APIError) {
        console.error("Claude API error", err.status, err.message);
        return json({ error: "ai_error" }, 502, h);
      }
      console.error(err);
      return json({ error: "server_error" }, 500, h);
    }
  },
};
