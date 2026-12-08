/*
  AUTO VALUE KZ — движок оценки автомобиля по аналогам.

  Модель:
    1. Подбор аналогов: та же марка и модель, год ±1 (если мало — расширяем до ±3),
       затем по возможности тот же тип топлива, коробка, привод и объём двигателя.
    2. Приведение цены аналога к параметрам клиента:
         P*ᵢ = Pᵢ / Kрегион(город аналога) · e^( b·(Yт − Yᵢ) + c·(Mт − Mᵢ)/100 000 )
    3. Вес похожести:
         wᵢ = e^( −dy·|Yт − Yᵢ| − dm·|Mт − Mᵢ|/100 000 )
    4. MAD-фильтр выбросов по log(P*ᵢ).
    5. Рынок = взвешенная медиана P*ᵢ; диапазон = взвешенные 25-й и 75-й процентили.
    6. Итог = рынок × Kсостояние × Kкомплектация × Kрегион(город клиента).
  Если аналоги взяты только из города клиента, Kрегион не применяется (нет двойного учёта).

  Все коэффициенты — в prices.js → ADL_PRICES.valuation. Они демонстрационные,
  их нужно откалибровать на реальных объявлениях.
*/
(function () {
  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  function weightedQuantile(items, q) {
    const s = [...items].sort((a, b) => a.price - b.price);
    const total = s.reduce((t, x) => t + x.weight, 0);
    let acc = 0;
    for (const x of s) { acc += x.weight; if (acc >= total * q) return x.price; }
    return s[s.length - 1].price;
  }

  // Применяет фильтр, только если после него остаётся не меньше minN аналогов
  function soft(pool, pred, minN) {
    const f = pool.filter(pred);
    return f.length >= minN ? [f, true] : [pool, false];
  }

  function evaluate(car, rows, cfg, now) {
    const V = cfg, minN = V.minAnalogs;
    const region = c => V.region[c] || V.region['Другой город'] || 1;
    const age = Math.max(1, now - car.year);
    const km = car.km || age * V.kmPerYear;
    const notes = [];

    let pool, source;
    if (car.manual && car.manual.length >= minN) {
      pool = car.manual.map(m => ({ year: m.year, km: m.km, price: m.price, city: car.city, manual: true }));
      source = 'manual';
    } else {
      pool = rows.filter(r => r.brand === car.brand && r.model === car.model);
      source = 'base';
    }
    if (pool.length < minN) return null;

    // 1. Год: ±1, затем ±2, ±3
    let yearWin = null;
    if (source === 'base') {
      yearWin = 1;
      let byYear = pool.filter(r => Math.abs(r.year - car.year) <= 1);
      while (byYear.length < V.targetAnalogs && yearWin < 3) { yearWin++; byYear = pool.filter(r => Math.abs(r.year - car.year) <= yearWin); }
      if (byYear.length < minN) { byYear = pool; yearWin = null; notes.push('мало машин близкого года — взяты все годы'); }
      pool = byYear;
    }

    // 2. Характеристики
    if (source === 'base') {
      for (const [key, label] of [['fuel', 'топливо'], ['gear', 'коробка'], ['drive', 'привод'], ['engine', 'объём']]) {
        if (!car[key]) continue;
        const [f, ok] = soft(pool, r => r[key] === car[key], minN);
        pool = f;
        if (!ok) notes.push(`${label}: мало аналогов, не учитывается`);
      }
    }

    // 3. Регион
    let regionMode = 'country';
    if (source === 'base' && car.city) {
      const local = pool.filter(r => r.city === car.city);
      if (local.length >= V.targetAnalogs) { pool = local; regionMode = 'city'; }
    }
    if (source === 'manual') regionMode = 'city';

    // 4. Приведение и веса
    let items = pool.map(r => {
      const norm = regionMode === 'city' ? 1 : region(r.city);
      const corr = Math.exp(V.yearCoefficient * (car.year - r.year) + V.mileageCoefficient * (km - r.km) / 100000);
      const weight = Math.exp(-V.yearWeight * Math.abs(car.year - r.year) - V.mileageWeight * Math.abs(km - r.km) / 100000);
      return { ...r, price: r.price / norm * corr, raw: r.price, weight };
    });

    // 5. MAD-фильтр
    const logs = items.map(x => Math.log(x.price)), m = median(logs);
    const mad = median(logs.map(l => Math.abs(l - m))) * 1.4826;
    let removed = 0;
    if (mad > 0 && items.length > minN) {
      const kept = items.filter((x, i) => Math.abs(logs[i] - m) <= V.madLimit * mad);
      if (kept.length >= minN) { removed = items.length - kept.length; items = kept; }
    }

    // 6. Итог
    const kCond = (V.condition.find(c => c[0] === car.condition) || [, , , 1])[3];
    const kTrim = (V.trim.find(t => t[0] === car.trim) || [, , 1])[2];
    const kReg = regionMode === 'city' ? 1 : region(car.city);
    const K = kCond * kTrim * kReg;
    const mid = weightedQuantile(items, 0.5) * K;
    let low = weightedQuantile(items, 0.25) * K, high = weightedQuantile(items, 0.75) * K;
    low = Math.min(low, mid * (1 - V.minSpread)); high = Math.max(high, mid * (1 + V.minSpread));

    // 7. Достоверность
    const spread = (high - low) / mid, n = items.length;
    const confidence = n >= 8 && spread < 0.16 ? 'high' : n >= 5 && spread < 0.28 ? 'medium' : 'low';

    return {
      mid, low, high,
      recommended: mid * V.recommendedK, quick: mid * V.quickSaleK,
      n, removed, yearWin, regionMode, source, km, kmGuessed: !car.km,
      kCond, kTrim, kReg, confidence, notes,
      analogs: items.sort((a, b) => b.weight - a.weight)
    };
  }

  window.AutoValue = { evaluate, weightedQuantile };
})();
