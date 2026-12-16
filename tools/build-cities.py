#!/usr/bin/env python3
"""Собирает SEO-страницы по городам из tools/cities_data.py.
Запуск из корня репозитория: python3 tools/build-cities.py
Пишет prodat-avto-*.html в корень. HTML руками не править — правки затрутся."""
import json, html, sys, os, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from cities_data import CITIES, HUB

BASE = "https://adlauto.kz/"
PHONE = "+77012652039"
PHONE_H = "+7 701 265 20 39"
WA = "77012652039"
CSS_V = "20261216"
e = html.escape

def wa(name):
    t = f"Здравствуйте! Хочу продать автомобиль ({name}). Подскажите, сколько можно получить?"
    return "https://wa.me/" + WA + "?text=" + urllib.parse.quote(t)

ORG = {"@type": "AutoDealer", "@id": BASE + "#org", "name": "ADL AUTO", "url": BASE,
       "telephone": PHONE, "image": BASE + "assets/story-poster.jpg",
       "address": {"@type": "PostalAddress", "addressLocality": "Астана", "addressCountry": "KZ"},
       "sameAs": ["https://instagram.com/adl.arenda_astana"]}

def area(c):
    if c["kind"] == "country": return {"@type": "Country", "name": "Казахстан"}
    if c["kind"] == "region": return {"@type": "AdministrativeArea", "name": c["name"]}
    return {"@type": "City", "name": c["name"]}

def ld(c):
    url = BASE + c["slug"]
    crumbs = [{"@type": "ListItem", "position": 1, "name": "Главная", "item": BASE}]
    if c["slug"] != HUB:
        crumbs.append({"@type": "ListItem", "position": 2, "name": "Казахстан", "item": BASE + HUB})
    crumbs.append({"@type": "ListItem", "position": len(crumbs) + 1, "name": c["name"], "item": url})
    graph = [
        ORG,
        {"@type": "Service", "name": "Помощь в продаже автомобиля " + c["loc"],
         "serviceType": "Продажа автомобиля, в том числе с действующим кредитом, с рассрочкой для покупателя без банка",
         "description": c["desc"], "url": url, "provider": {"@id": BASE + "#org"}, "areaServed": area(c),
         "availableChannel": {"@type": "ServiceChannel", "servicePhone": {"@type": "ContactPoint", "telephone": PHONE, "contactType": "sales"}}},
        {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq(c)]},
        {"@type": "BreadcrumbList", "itemListElement": crumbs},
    ]
    return json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False)

def faq(c):
    common = [("Сколько стоит ваша помощь в продаже?", "Условия и стоимость сопровождения менеджер объяснит на консультации, до подписания договора."),
              ("Как быстро вы свяжетесь после заявки?", "Заявка с сайта сразу уходит менеджеру в WhatsApp. Можно не ждать и написать или позвонить самому: " + PHONE_H + ".")]
    return c["faq"] + common

def city_links(c):
    out = []
    for o in CITIES:
        label = "Весь Казахстан" if o["slug"] == HUB else o["name"]
        if o["slug"] == c["slug"]:
            out.append(f'<span class="city cur" aria-current="page">{e(label)}</span>')
        else:
            out.append(f'<a class="city" href="{o["slug"]}">Продать авто {e(o["loc"]) if o["slug"] != HUB else "по Казахстану"}</a>')
    return "\n        ".join(out)

def page(c):
    url = BASE + c["slug"]
    crumb = '<a href="about.html">Главная</a>'
    if c["slug"] != HUB: crumb += f' <span>/</span> <a href="{HUB}">Казахстан</a>'
    crumb += f' <span>/</span> {e(c["name"])}'
    office = "Офис в Астане" if c.get("office") or c["kind"] == "country" else "Онлайн через WhatsApp · офис в Астане"
    h1 = "".join(f'<span class="ln">{e(x)}</span>' for x in c["h1"])
    local = "\n        ".join(f"<p>{e(p)}</p>" for p in c["local"])
    fit = "\n        ".join(f'<div class="of">{e(x)}</div>' for x in c["fit"])
    faqs = "\n        ".join(f"<details class=\"qa\"><summary>{e(q)}</summary><p>{e(a)}</p></details>" for q, a in faq(c))
    return f'''<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(c["title"])}</title>
<meta name="description" content="{e(c["desc"])}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="{url}">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<meta name="theme-color" content="#0f1013">
<meta property="og:type" content="website">
<meta property="og:locale" content="ru_RU">
<meta property="og:site_name" content="ADL AUTO">
<meta property="og:title" content="{e(c["title"])}">
<meta property="og:description" content="{e(c["desc"])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{BASE}assets/story-poster.jpg">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{ld(c)}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@600;800&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="city.css?v={CSS_V}">
<link rel="stylesheet" href="theme.css?v=20261214">
</head>
<body>
<header>
  <div class="wrap nav">
    <a href="about.html" class="logo">ADL <span>AUTO</span></a>
    <nav class="links">
      <a href="calc.html">Калькулятор</a>
      <a href="#how">Как это работает</a>
      <a href="#faq">Вопросы</a>
      <a href="#cities">Города</a>
    </nav>
    <a class="btn btn-w" href="index.html#start">Оставить заявку</a>
  </div>
</header>
<main>
  <section class="hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Навигация">{crumb}</nav>
      <div class="eyebrow">ADL AUTO · {e(c["name"])} · {office}</div>
      <h1>{h1}</h1>
      <p class="lead">{e(c["lead"])}</p>
      <div class="cta">
        <a class="btn btn-w" href="index.html#start">Продать мой автомобиль <span class="a">→</span></a>
        <a class="btn btn-o" href="{wa(c["name"])}" target="_blank" rel="noopener">Написать в WhatsApp</a>
        <a class="btn btn-o" href="calc.html">Рассчитать взнос</a>
      </div>
    </div>
  </section>

  <section>
    <div class="wrap two">
      <h2>{e(c["local_h"])}</h2>
      <div class="txt">
        {local}
      </div>
    </div>
  </section>

  <section id="how">
    <div class="wrap">
      <h2>Как это работает</h2>
      <p class="sub">Это не выкуп: мы помогаем продать вашу машину покупателю, который платит в рассрочку без банка.</p>
      <div class="steps">
        <div class="step"><b>Заявка</b><span>Заполните <a href="index.html#start">анкету</a> или напишите в WhatsApp: марка, год, пробег, кредит, если он есть.</span></div>
        <div class="step"><b>Оценка</b><span>Оцениваем авто и считаем первоначальный взнос. Примерно прикинуть можно в <a href="calc.html">калькуляторе</a>.</span></div>
        <div class="step"><b>Договор</b><span>Юрист готовит медиативный договор: взнос, график платежей, обязанности сторон.</span></div>
        <div class="step"><b>Сделка</b><span>Вы получаете первоначальный взнос, новый владелец выплачивает остаток по графику.</span></div>
      </div>
    </div>
  </section>

  <section>
    <div class="wrap">
      <h2>Кому это подходит</h2>
      <div class="offer">
        {fit}
      </div>
    </div>
  </section>

  <section>
    <div class="wrap card">
      <h2>{e(c["buy_h"])}</h2>
      <p>{e(c["buy"])}</p>
      <a class="btn btn-b" href="calc.html#buy">Посчитать ежемесячный платёж <span class="a">→</span></a>
    </div>
  </section>

  <section id="faq">
    <div class="wrap">
      <h2>Вопросы о продаже авто {e(c["in_"])}</h2>
      <div class="faq">
        {faqs}
      </div>
    </div>
  </section>

  <section id="cities">
    <div class="wrap">
      <h2>Работаем по всему Казахстану</h2>
      <div class="cities">
        {city_links(c)}
      </div>
    </div>
  </section>

  <section>
    <div class="wrap band">
      <h2>Узнайте, сколько можно получить за ваш автомобиль</h2>
      <p>Короткая анкета займёт около двух минут. Или сразу позвоните: <a href="tel:{PHONE}">{PHONE_H}</a>.</p>
      <div class="cta">
        <a class="btn btn-b" href="index.html#start">Оставить заявку <span class="a">→</span></a>
        <a class="btn btn-o" href="{wa(c["name"])}" target="_blank" rel="noopener">WhatsApp</a>
      </div>
    </div>
  </section>
</main>
<footer>
  <div class="wrap">
    <a href="about.html" class="logo">ADL <span>AUTO</span></a>
    <span>Помогаем продать ваш автомобиль · рассрочка без банка · офис в Астане · <a href="tel:{PHONE}">{PHONE_H}</a></span>
    <a href="{HUB}">Города Казахстана</a>
  </div>
</footer>
<script src="config.js"></script>
<script src="chat-widget.js?v=20261210b" defer></script>
</body>
</html>
'''

for c in CITIES:
    open(c["slug"], "w", encoding="utf-8").write(page(c))
    print("ok", c["slug"])
