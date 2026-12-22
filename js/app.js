/* إنجليزي عام B1 — المكتبة المشتركة: التخزين، النطق TTS، القاموس، النقر على الكلمات، الإملاء */
(function () {
  'use strict';

  /* ---------------- Storage helpers ---------------- */
  const store = {
    get(k, d) {
      try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  let toastTimer = null;
  function toast(msg) {
    let el = document.getElementById('engToast');
    if (!el) { el = document.createElement('div'); el.id = 'engToast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
  }

  /* ---------------- Speech synthesis (TTS) ---------------- */
  const TTS = {
    supported: typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined',
    voices: [],
    voiceURI: store.get('eng_tts_voice', null),
    _token: 0,
    _active: null,
    init() {
      if (!this.supported) return;
      const refresh = () => {
        try { this.voices = window.speechSynthesis.getVoices().filter(v => /^en(-|_|$)/i.test(v.lang || '')); } catch (e) { this.voices = []; }
        document.dispatchEvent(new CustomEvent('eng:voices'));
      };
      refresh();
      try { window.speechSynthesis.addEventListener('voiceschanged', refresh); } catch (e) { window.speechSynthesis.onvoiceschanged = refresh; }
    },
    englishVoices() {
      if (!this.supported) return [];
      if (!this.voices.length) {
        try { this.voices = window.speechSynthesis.getVoices().filter(v => /^en(-|_|$)/i.test(v.lang || '')); } catch (e) {}
      }
      return this.voices;
    },
    pick(userVoiceURI) {
      const vs = this.englishVoices();
      if (!vs.length) return null;
      const uri = userVoiceURI || this.voiceURI;
      if (uri) { const m = vs.find(v => v.voiceURI === uri); if (m) return m; }
      return vs.find(v => /^en[-_]US/i.test(v.lang)) || vs.find(v => /^en[-_]GB/i.test(v.lang)) || vs[0];
    },
    setVoice(uri) { this.voiceURI = uri || null; store.set('eng_tts_voice', this.voiceURI); },
    makeUtterance(text, opts) {
      const u = new SpeechSynthesisUtterance(text);
      const v = opts.voice || this.pick(opts.voiceURI);
      if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = opts.lang || 'en-US'; }
      u.rate = Math.min(2, Math.max(0.4, Number(opts.rate) || 1));
      u.pitch = 1;
      u.volume = 1;
      return u;
    },
    /* يتكلم جملة واحدة أو أكتر بالترتيب. opts: {rate, voice, voiceURI, onItem(i), onDone(), onState(state)} */
    speakQueue(items, opts) {
      opts = opts || {};
      if (typeof items === 'string') items = [items];
      this.stop();
      const token = ++this._token;
      const state = { token };
      this._active = state;
      const finish = () => {
        if (token !== this._token) return;
        this._active = null;
        if (opts.onItem) { try { opts.onItem(-1); } catch (e) {} }
        if (opts.onState) { try { opts.onState('done'); } catch (e) {} }
        if (opts.onDone) { try { opts.onDone(); } catch (e) {} }
      };
      if (!this.supported) {
        if (opts.onUnsupported) { try { opts.onUnsupported(); } catch (e) {} }
        setTimeout(finish, 30);
        return;
      }
      if (opts.onState) { try { opts.onState('playing'); } catch (e) {} }
      const rate = Number(opts.rate) || 1;
      let i = 0;
      const next = () => {
        if (token !== this._token) return;
        if (i >= items.length) { finish(); return; }
        const idx = i++;
        if (opts.onItem) { try { opts.onItem(idx); } catch (e) {} }
        const text = String(items[idx] || '').trim();
        if (!text) { next(); return; }
        let settled = false;
        let timer = null;
        const done = () => {
          if (settled || token !== this._token) return;
          settled = true;
          clearTimeout(timer);
          setTimeout(next, 110);
        };
        try {
          const u = this.makeUtterance(text, { rate, voice: opts.voice, voiceURI: opts.voiceURI });
          u.onend = done;
          u.onerror = done;
          const words = text.split(/\s+/).length;
          timer = setTimeout(done, Math.max(3200, (words * 520) / rate + 3000));
          window.speechSynthesis.speak(u);
        } catch (e) { done(); }
      };
      next();
    },
    speak(text, opts) { this.speakQueue([text], opts); },
    stop() {
      this._token = (this._token || 0) + 1;
      this._active = null;
      if (this.supported) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    }
  };
  TTS.init();

  /* زر نطق سريع: يشتغل على أي عنصر فيه data-say */
  function speakButton(btn, text, opts) {
    if (!btn) return;
    if (btn.classList.contains('speaking')) { TTS.stop(); btn.classList.remove('speaking'); return; }
    $$('.speak-btn.speaking').forEach(b => b.classList.remove('speaking'));
    btn.classList.add('speaking');
    TTS.speak(text, Object.assign({}, opts || {}, {
      onDone: () => btn.classList.remove('speaking'),
      onUnsupported: () => { btn.classList.remove('speaking'); toast('النطق مش متاح على المتصفح ده'); }
    }));
  }

  /* ---------------- Dictionary ---------------- */
  const DICT = Object.assign({}, window.ENG_DICT || {});
  const EXTRA = {
    "stuck": "عالق / متزنّق / مش قادر يتحرك",
    "am": "أكون (مع I)",
    "is": "يكون (هو/هي)",
    "are": "يكونون / تكون",
    "was": "كان",
    "were": "كانوا",
    "been": "كان (اسم مفعول من be)",
    "being": "كائن / يجري",
    "did": "فعل (ماضي do) / عمل",
    "does": "يفعل (مضارع do)",
    "done": "تم / منتهي",
    "has": "عنده / يملك",
    "had": "كان عنده / ملك (ماضي)",
    "went": "ذهب / راح",
    "gone": "ذهب / راح (اسم مفعول)",
    "said": "قال",
    "made": "عمل / صنع",
    "took": "أخد",
    "taken": "مأخوذ / اتخذ",
    "got": "حصل على / بقى",
    "gotten": "حصل على (أمريكي)",
    "came": "جه / جاء",
    "come": "يجيء / يأتي",
    "saw": "شاف / شاهد",
    "seen": "شاف (اسم مفعول)",
    "knew": "عرف",
    "known": "معروف",
    "thought": "فكّر / اعتقد / فكرة",
    "found": "لقى / وجد",
    "gave": "أعطى / ادّى",
    "given": "معطى",
    "told": "قال لـ / أخبر",
    "felt": "حسّ / شعر بـ",
    "left": "ساب / مشي / شمال",
    "kept": "حافظ على / احتفظ",
    "began": "بدأ",
    "begun": "بدأ (اسم مفعول)",
    "brought": "جاب / أحضر",
    "bought": "اشترى",
    "caught": "مسك / لحق بـ",
    "taught": "درّس / علّم",
    "chose": "اختار",
    "chosen": "مختار",
    "spoke": "اتكلم",
    "spoken": "منطوق / متكلم",
    "wrote": "كتب",
    "written": "مكتوب",
    "drove": "ساق / قاد",
    "driven": "مقود / مدفوع",
    "ate": "أكل",
    "eaten": "مأكول",
    "drank": "شرب",
    "drunk": "شرب (اسم مفعول)",
    "ran": "جرى / أدار",
    "sat": "قعد / جلس",
    "stood": "وقف",
    "understood": "فهم",
    "wore": "لبس",
    "worn": "مبسوط / بالي",
    "won": "كسب / فاز",
    "lost": "خسر / ضاع",
    "paid": "دفع",
    "met": "قابل / التقى",
    "sent": "أرسل / بعت",
    "built": "بنى",
    "spent": "صرف / قضى (وقت)",
    "heard": "سمع",
    "held": "مسك / عقد",
    "broke": "كسر",
    "broken": "مكسور",
    "fell": "وقع",
    "fallen": "واقع",
    "flew": "طار / سافر بالطيران",
    "flown": "طار (اسم مفعول)",
    "forgot": "نسي",
    "forgotten": "منسي",
    "grew": "كبر / نما",
    "grown": "كبير / نامي",
    "rode": "ركب",
    "ridden": "مركوب",
    "rang": "رنّ",
    "rung": "رنّ (اسم مفعول)",
    "sang": "غنّى",
    "sung": "مغنّى",
    "slept": "نام",
    "sold": "باع",
    "stole": "سرق",
    "stolen": "مسروق",
    "swam": "عام / سبح",
    "swum": "سبح (اسم مفعول)",
    "threw": "رمى",
    "thrown": "مرميّ",
    "woke": "صحا / استيقظ",
    "woken": "صاحي (اسم مفعول)",
    "children": "أطفال",
    "men": "رجالة",
    "women": "ستات / نساء",
    "feet": "أقدام",
    "teeth": "أسنان",
    "lives": "حياة (جمع) / يعيش",
    "wives": "زوجات",
    "knives": "سكاكين",
    "leaves": "أوراق شجر / يسيب",
    "halves": "أنصاف",
    "wolves": "ديابة",
    "shelves": "رفوف",
    "don't": "لا / مش (نفي مضارع)",
    "doesn't": "لا / مش (نفي مضارع)",
    "didn't": "لم / ما...ش (نفي ماضي)",
    "isn't": "مش / ليس",
    "aren't": "مش / لستم",
    "wasn't": "ماكانش",
    "weren't": "ماكانوش",
    "can't": "مش قادر / لا يستطيع",
    "cannot": "لا يستطيع",
    "couldn't": "مقدرتش / لم يستطع",
    "won't": "مش هـ / لن",
    "wouldn't": "مش هـ / لن (شرط)",
    "shouldn't": "مفروض ما...ش / لا ينبغي",
    "haven't": "لم / ما...ش",
    "hasn't": "لم / ما...ش",
    "hadn't": "لم يكن قد",
    "i'm": "أنا",
    "i've": "أنا عندي / لقد",
    "i'll": "هَـ (أنا) / سوف",
    "i'd": "كنت سـ / عايز",
    "it's": "إنه / ده / هي",
    "that's": "ده / ذلك",
    "there's": "فيه / يوجد",
    "what's": "إيه / ما هو",
    "let's": "خلينا / دعنا",
    "he's": "هو / عنده",
    "she's": "هي / عندها",
    "we're": "إحنا",
    "they're": "هم",
    "you're": "إنت / أنتم",
    "we've": "عندنا / لقد",
    "they've": "عندهم / لقد",
    "you've": "عندك / لقد",
    "we'll": "هنـ / سوف",
    "they'll": "هيـ / سوف",
    "you'll": "هتـ / سوف",
    "he'll": "هيـ / سوف",
    "she'll": "هتـ / سوف",
    "here's": "إليك / ها هو",
    "who's": "مين / الذي",
    "where's": "فين",
    "how's": "إزاي / عامل إيه"
  };
  Object.assign(DICT, EXTRA);

  const IRREG = {
    went: 'go', gone: 'go', did: 'do', does: 'do', done: 'do', was: 'be', were: 'be', been: 'be', being: 'be',
    had: 'have', has: 'have', said: 'say', made: 'make', took: 'take', taken: 'take', came: 'come', got: 'get',
    gotten: 'get', saw: 'see', seen: 'see', knew: 'know', known: 'know', thought: 'think', found: 'find',
    gave: 'give', given: 'give', told: 'tell', felt: 'feel', left: 'leave', kept: 'keep', began: 'begin', begun: 'begin',
    brought: 'bring', bought: 'buy', caught: 'catch', taught: 'teach', chose: 'choose', chosen: 'choose',
    spoke: 'speak', spoken: 'speak', wrote: 'write', written: 'write', drove: 'drive', driven: 'drive', ate: 'eat',
    eaten: 'eat', drank: 'drink', drunk: 'drink', ran: 'run', sat: 'sit', stood: 'stand', understood: 'understand',
    wore: 'wear', worn: 'wear', won: 'win', lost: 'lose', paid: 'pay', met: 'meet', sent: 'send', built: 'build',
    spent: 'spend', heard: 'hear', held: 'hold', broke: 'break', broken: 'break', fell: 'fall', fallen: 'fall',
    flew: 'fly', flown: 'fly', forgot: 'forget', forgotten: 'forget', grew: 'grow', grown: 'grow', rode: 'ride',
    ridden: 'ride', rang: 'ring', rung: 'ring', sang: 'sing', sung: 'sing', slept: 'sleep', sold: 'sell',
    stole: 'steal', stolen: 'steal', swam: 'swim', swum: 'swim', threw: 'throw', thrown: 'throw', woke: 'wake',
    woken: 'wake', children: 'child', men: 'man', women: 'woman', feet: 'foot', teeth: 'tooth', lives: 'life',
    wives: 'wife', knives: 'knife', leaves: 'leaf', halves: 'half', wolves: 'wolf', shelves: 'shelf',
    stuck: 'stick'
  };

  function cleanWord(raw) {
    return String(raw || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
  }

  function dictLookup(raw) {
    let w = cleanWord(raw);
    if (!w) return null;
    const tryKeys = (cands) => {
      for (const c of cands) { if (c && Object.prototype.hasOwnProperty.call(DICT, c)) return { base: c, meaning: DICT[c] }; }
      return null;
    };
    // exact (including contractions & phrases)
    if (DICT[w]) return { word: w, base: w, meaning: DICT[w] };
    // possessive
    if (w.endsWith("'s")) {
      const r = dictLookup(w.slice(0, -2));
      if (r) return Object.assign({}, r, { word: w, possessive: true });
    }
    if (w.endsWith("s'")) {
      const r = dictLookup(w.slice(0, -1));
      if (r) return Object.assign({}, r, { word: w, possessive: true });
    }
    // irregular
    if (IRREG[w]) {
      const r = tryKeys([IRREG[w]]);
      if (r) return { word: w, base: r.base, meaning: r.meaning, inflected: true };
      if (DICT[w]) return { word: w, base: w, meaning: DICT[w] };
    }
    // suffix rules
    const cands = [];
    const add = (...xs) => xs.forEach(x => { if (x && x.length > 1) cands.push(x); });
    if (w.endsWith('ies') && w.length > 3) add(w.slice(0, -3) + 'y');
    if (w.endsWith('ied') && w.length > 3) add(w.slice(0, -3) + 'y');
    if (w.endsWith('es')) add(w.slice(0, -2), w.slice(0, -1));
    if (w.endsWith('s') && !w.endsWith('ss') && w.length > 2) add(w.slice(0, -1));
    if (w.endsWith('ing') && w.length > 4) {
      const stem = w.slice(0, -3);
      add(stem, stem + 'e', stem + stem.slice(-1));
      if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) add(stem.slice(0, -1));
    }
    if (w.endsWith('ed') && w.length > 3) {
      const stem = w.slice(0, -2);
      add(stem, w.slice(0, -1), stem + stem.slice(-1));
      if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) add(stem.slice(0, -1));
    }
    if (w.endsWith('ily') && w.length > 4) add(w.slice(0, -3) + 'y');
    if (w.endsWith('ly') && w.length > 3) add(w.slice(0, -2));
    if (w.endsWith('er') && w.length > 3) { const st = w.slice(0, -2); add(st, st + 'e', w.slice(0, -1)); if (st.length > 2 && st[st.length - 1] === st[st.length - 2]) add(st.slice(0, -1)); }
    if (w.endsWith('est') && w.length > 4) add(w.slice(0, -3), w.slice(0, -3) + 'e');
    if (w.endsWith('ness') && w.length > 5) add(w.slice(0, -4));
    if (w.endsWith('ment') && w.length > 5) add(w.slice(0, -4));
    // doubled / silent e before suffix fallback
    const r = tryKeys(cands);
    if (r) return { word: w, base: r.base, meaning: r.meaning, inflected: true };
    return null;
  }

  /* Multi-word expressions from dictionary + stories glossary */
  const multiMap = new Map();
  function addPhrase(key, entry) {
    const k = String(key || '').toLowerCase().replace(/[’]/g, "'").trim();
    if (!k || !/\s/.test(k)) return;
    const parts = k.split(/\s+/);
    multiMap.set(k, Object.assign({ key: k, phrase: true }, entry));
  }
  Object.keys(DICT).forEach(k => { if (/\s/.test(k)) addPhrase(k, { meaning: DICT[k], source: 'dictionary' }); });
  (window.ENG_STORIES || []).forEach(st => (st.glossary || []).forEach(g => addPhrase(g.w, { meaning: g.ar, pos: g.pos, ex: g.ex, source: 'story' })));
  (window.ENG_PHRASES ? (window.ENG_PHRASES.dialogues || []) : []).forEach(d => {});
  let multiByFirst = null;
  function getMultiIndex() {
    if (multiByFirst) return multiByFirst;
    multiByFirst = new Map();
    const keys = Array.from(multiMap.keys()).sort((a, b) => b.split(/\s+/).length - a.split(/\s+/).length);
    for (const k of keys) {
      const parts = k.split(/\s+/);
      const first = parts[0];
      if (!multiByFirst.has(first)) multiByFirst.set(first, []);
      multiByFirst.get(first).push(parts);
    }
    return multiByFirst;
  }

  /* ---------------- Tokenizing & rendering English text ---------------- */
  const WORD_CHAR = /[A-Za-z0-9'’\-]/;

  function splitSentences(text) {
    const s = String(text || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
    if (!s) return [];
    const abbr = ['Mr', 'Mrs', 'Ms', 'Dr', 'Prof', 'St', 'vs', 'etc', 'e.g', 'i.e', 'No', 'Jan', 'Feb', 'Mar', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let safe = s;
    abbr.forEach((a, i) => { safe = safe.replace(new RegExp('\\b' + a.replace(/\./g, '\\.') + '\\.', 'g'), a + '\u0001'); });
    const parts = safe.split(/(?<=[.!?؟])\s+(?=["'“”‘(]?[A-Z0-9])|\n+/).map(x => x.replace(/\u0001/g, '.').trim()).filter(Boolean);
    if (parts.length <= 1) {
      const simple = safe.split(/(?<=[.!?])\s+/).map(x => x.replace(/\u0001/g, '.').trim()).filter(Boolean);
      return simple.length ? simple : [s];
    }
    return parts;
  }

  /* يحوّل نص إنجليزي إلى HTML: كل كلمة قابلة للنقر + عبارات مظللة */
  function renderEnglish(text, opts) {
    opts = opts || {};
    const gloss = opts.glossaryMap || null;
    const hlPhrases = opts.highlightPhrases !== false;
    const idx = getMultiIndex();
    // split into segments: words & gaps
    const segs = [];
    const re = /[A-Za-z]+(?:['’\-][A-Za-z]+)*/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) segs.push({ t: 'gap', s: text.slice(last, m.index) });
      segs.push({ t: 'w', s: m[0], low: m[0].toLowerCase().replace(/’/g, "'") });
      last = m.index + m[0].length;
    }
    if (last < text.length) segs.push({ t: 'gap', s: text.slice(last) });

    let out = '';
    let i = 0;
    while (i < segs.length) {
      const seg = segs[i];
      if (seg.t !== 'w') { out += esc(seg.s); i++; continue; }
      // try phrase match
      let matched = null;
      if (hlPhrases) {
        const cands = idx.get(seg.low);
        if (cands) {
          for (const parts of cands) {
            // parts length >= 2
            let k = i, pi = 0, endPos = i, ok = true, raw = '';
            while (pi < parts.length) {
              if (k >= segs.length) { ok = false; break; }
              if (segs[k].t === 'w') {
                if (segs[k].low !== parts[pi]) { ok = false; break; }
                if (pi === 0) raw = segs[k].s; else raw += segs[k].s;
                endPos = k; pi++; k++;
              } else {
                // only whitespace gaps are allowed inside a phrase
                if (/^\s+$/.test(segs[k].s)) { raw += segs[k].s; k++; }
                else { ok = false; break; }
              }
            }
            if (ok) { matched = { parts, raw, endPos, key: parts.join(' ') }; break; }
          }
        }
      }
      if (matched) {
        const entry = multiMap.get(matched.key);
        // raw contains trailing whitespace that may precede next word; strip & push trailing gap separately
        let rawTxt = matched.raw;
        let trailing = '';
        while (/\s$/.test(rawTxt)) { trailing = rawTxt.slice(-1) + trailing; rawTxt = rawTxt.slice(0, -1); }
        const isHl = !!(gloss && (gloss.has(matched.key) || gloss.has(matched.key.replace(/-/g, ' '))));
        const dictionaryFallback = dictLookup(matched.parts.join(' ')) || (matched.parts[0] && dictLookup(matched.parts.join(' ')));
        const meaning = entry ? entry.meaning : (dictLookup(matched.key) || {}).meaning;
        out += '<span class="w phr' + (isHl ? ' hl' : '') + '" data-w="' + esc(matched.key) + '" data-phrase="1" role="button" tabindex="0">' + esc(rawTxt) + '</span>';
        i = matched.endPos + 1;
        if (trailing) out += esc(trailing);
        continue;
      }
      const low = seg.low;
      const isHl = !!(gloss && gloss.has(low));
      out += '<span class="w' + (isHl ? ' hl' : '') + '" data-w="' + esc(low) + '" role="button" tabindex="0">' + esc(seg.s) + '</span>';
      i++;
    }
    return out;
  }

  function makeGlossaryMap(story) {
    const map = new Map();
    (story.glossary || []).forEach(g => map.set(String(g.w).toLowerCase(), g));
    return map;
  }

  /* ---------------- Word sheet (bottom sheet) ---------------- */
  let sheetEls = null;
  function ensureSheet() {
    if (sheetEls) return sheetEls;
    const root = document.createElement('div');
    root.id = 'engSheetRoot';
    root.className = 'sheet-backdrop hidden';
    root.innerHTML =
      '<div class="word-sheet" role="dialog" aria-modal="true" aria-label="معنى الكلمة">' +
        '<div class="sheet-head">' +
          '<div class="sheet-word" id="sheetWord" dir="ltr"></div>' +
          '<button class="close-x" id="sheetClose" aria-label="إغلاق">✕</button>' +
        '</div>' +
        '<div class="sheet-actions">' +
          '<button class="btn sm primary" id="sheetSpeak">🔊 اسمع النطق</button>' +
          '<button class="btn sm gold" id="sheetSave">⭐ أضف لكلماتي</button>' +
        '</div>' +
        '<div class="sheet-mean" id="sheetMean"><small>المعنى</small><span>جاري البحث…</span></div>' +
        '<div class="sheet-extra" id="sheetExtra"></div>' +
      '</div>';
    document.body.appendChild(root);
    root.addEventListener('click', e => { if (e.target === root) closeSheet(); });
    const closeBtn = root.querySelector('#sheetClose');
    closeBtn.addEventListener('click', closeSheet);
    sheetEls = {
      root,
      word: root.querySelector('#sheetWord'),
      mean: root.querySelector('#sheetMean'),
      extra: root.querySelector('#sheetExtra'),
      speak: root.querySelector('#sheetSpeak'),
      save: root.querySelector('#sheetSave')
    };
    sheetEls.speak.addEventListener('click', () => {
      const w = sheetEls.current ? sheetEls.current.display : '';
      if (w) speakButton(sheetEls.speak, w.replace(/\.\.\.$/, ''), { rate: 0.9 });
    });
    sheetEls.save.addEventListener('click', () => {
      const cur = sheetEls.current;
      if (!cur || !cur.meaning) { toast('لسه مفيش معنى نحفظه'); return; }
      const ok = addMyWord({ w: cur.display, mean: cur.meaning, ex: cur.ex || '', addedAt: Date.now() });
      toast(ok ? 'اتضافت لكلماتي ⭐' : 'الكلمة موجودة عندك بالفعل');
      sheetEls.save.textContent = '✅ في كلماتي';
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !root.classList.contains('hidden')) closeSheet(); });
    return sheetEls;
  }
  function closeSheet() {
    if (!sheetEls) return;
    sheetEls.root.classList.add('hidden');
    document.body.style.overflow = '';
    TTS.stop();
  }
  function addMyWord(item) {
    const list = store.get('eng_mywords', []);
    const key = String(item.w || '').toLowerCase().trim();
    if (!key) return false;
    if (list.some(x => String(x.w || '').toLowerCase().trim() === key)) return false;
    list.unshift({ w: String(item.w).trim(), mean: item.mean || '', ex: item.ex || '', addedAt: Date.now() });
    store.set('eng_mywords', list.slice(0, 800));
    document.dispatchEvent(new CustomEvent('eng:mywords'));
    return true;
  }

  function onlineTranslation(word) {
    return new Promise((resolve, reject) => {
      if (!navigator.onLine) { reject(new Error('offline')); return; }
      const cache = store.get('eng_online_cache', {});
      const key = word.toLowerCase();
      if (cache[key]) { resolve(cache[key]); return; }
      const url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(word) + '&langpair=en|ar';
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => { try { ctl && ctl.abort(); } catch (e) {} }, 7000);
      fetch(url, ctl ? { signal: ctl.signal } : {}).then(r => r.json()).then(j => {
        clearTimeout(timer);
        let t = j && j.responseData && j.responseData.translatedText;
        if (!t) throw new Error('no translation');
        t = String(t).trim();
        if (/^[A-Za-z\s]+$/.test(t)) throw new Error('untranslated');
        cache[key] = t; store.set('eng_online_cache', cache);
        resolve(t);
      }).catch(err => { clearTimeout(timer); reject(err); });
    });
  }

  /* فتح شيت معنى الكلمة. opts: {glossaryMap, context} */
  function openWordSheet(rawWord, opts) {
    opts = opts || {};
    const sheets = ensureSheet();
    const display = String(rawWord || '').trim();
    const key = display.toLowerCase().replace(/’/g, "'");
    sheets.current = { display, meaning: '', ex: '' };
    sheets.word.textContent = display;
    sheets.mean.innerHTML = '<small>المعنى</small><span>جاري البحث…</span>';
    sheets.extra.innerHTML = '';
    sheets.save.textContent = '⭐ أضف لكلماتي';
    sheets.root.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    TTS.stop();
    speakButton(sheets.speak, display, { rate: 0.88 });

    let g = null;
    if (opts.glossaryMap && opts.glossaryMap.get(key)) g = opts.glossaryMap.get(key);
    if (!g && multiMap.has(key)) g = multiMap.get(key);
    // single word: if glossary key is phrase-like, still allow
    let d = null;
    if (g) {
      d = dictLookup(key);
      if (d && d.base === key && d.meaning === g.ar) d = null;
    } else {
      d = dictLookup(key);
    }

    const parts = [];
    if (g) {
      parts.push('<div><small>' + (g.pos ? 'في القصة (' + esc(g.pos) + ')' : 'المعنى') + '</small><span>' + esc(g.ar) + '</span></div>');
      if (g.ex) sheets.current.ex = g.ex;
    }
    if (d && d.meaning && (!g || d.meaning !== g.ar)) {
      parts.push('<div><small>' + (g ? 'معنى عام' : (d.base && d.base !== key ? 'الأصل: ' + esc(d.base) : 'المعنى')) + '</small><span>' + esc(d.meaning) + '</span></div>');
    }
    if (parts.length) {
      sheets.mean.innerHTML = parts.join('');
      sheets.current.meaning = g ? g.ar : d.meaning;
      if (d && g) sheets.extra.innerHTML = '💡 الكلمة الأصلية: <b dir="ltr">' + esc(d.base || key) + '</b>';
      const list = store.get('eng_mywords', []);
      if (list.some(x => String(x.w).toLowerCase() === key)) sheets.save.textContent = '✅ في كلماتي';
      return;
    }
    // not found locally → online
    if (!navigator.onLine) {
      sheets.mean.innerHTML = '<small>المعنى</small><span>مش موجودة في القاموس المحلي، ومفيش إنترنت دلوقتي. جرّب تفتحها أونلاين أو أضفها لكلماتك.</span>';
      return;
    }
    sheets.mean.innerHTML = '<small>المعنى</small><span>مش موجودة في القاموس المحلي — بندوّر أونلاين…</span>';
    onlineTranslation(display).then(t => {
      if (sheets.current && sheets.current.display !== display) return;
      sheets.mean.innerHTML = '<small>ترجمة أونلاين</small><span>' + esc(t) + '</span>';
      sheets.current.meaning = t;
      const list = store.get('eng_mywords', []);
      sheets.save.textContent = list.some(x => String(x.w).toLowerCase() === key) ? '✅ في كلماتي' : '⭐ أضف لكلماتي';
    }).catch(() => {
      if (sheets.current && sheets.current.display !== display) return;
      sheets.mean.innerHTML = '<small>المعنى</small><span>مقدرتش أترجمها أونلاين. جرّب كلمة تانية أو انطقها بالإنجليزي.</span>';
    });
  }

  /* Global click delegation for .w inside text areas rendered by renderEnglish */
  document.addEventListener('click', e => {
    const w = e.target.closest ? e.target.closest('.w') : null;
    if (!w) return;
    const scope = w.closest('[data-glossary-scope]');
    let gmap = null;
    if (scope && scope._glossaryMap) gmap = scope._glossaryMap;
    openWordSheet(w.getAttribute('data-w') || w.textContent, { glossaryMap: gmap });
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const w = e.target.closest ? e.target.closest('.w') : null;
    if (!w) return;
    e.preventDefault();
    w.click();
  });

  /* ---------------- Dictation helpers ---------------- */
  function normTokens(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/[-–—]/g, ' ')
      .replace(/[^a-z0-9'\s]/g, ' ')
      .replace(/'+/g, "'")
      .split(/\s+/)
      .map(t => t.replace(/^'+|'+$/g, ''))
      .filter(Boolean);
  }
  /* LCS diff: يرجع [{op:'ok'|'miss'|'extra', a:'', u:''}] + accuracy */
  function diffText(answer, user) {
    const A = normTokens(answer), U = normTokens(user);
    const n = A.length, m = U.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = A[i] === U[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const ops = [];
    let i = 0, j = 0, matches = 0;
    while (i < n && j < m) {
      if (A[i] === U[j]) { ops.push({ op: 'ok', a: A[i], u: U[j] }); i++; j++; matches++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ op: 'miss', a: A[i], u: '' }); i++; }
      else { ops.push({ op: 'extra', a: '', u: U[j] }); j++; }
    }
    while (i < n) { ops.push({ op: 'miss', a: A[i], u: '' }); i++; }
    while (j < m) { ops.push({ op: 'extra', a: '', u: U[j] }); j++; }
    const denom = Math.max(n, m) || 1;
    const accuracy = Math.max(0, Math.round((matches / denom) * 100));
    return { ops, accuracy, perfect: matches === n && matches === m && n > 0, matches, total: n };
  }
  function renderDiff(ops) {
    return ops.map(o => {
      if (o.op === 'ok') return '<span class="dt ok">' + esc(o.u) + '</span>';
      if (o.op === 'miss') return '<span class="dt miss">' + esc(o.a) + '</span>';
      return '<span class="dt bad">' + esc(o.u) + '</span>';
    }).join('');
  }
  /* quiet pause for dictation replay */
  function speakSlow(text, rate, opts) {
    TTS.speak(text, Object.assign({ rate: rate || 0.72 }, opts || {}));
  }

  /* ---------------- Service worker ---------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  window.ENG = {
    store, $, $$, esc, shuffle, toast,
    TTS, speakButton,
    DICT, dictLookup, lookups: dictLookup,
    addPhrase, multiMap,
    splitSentences, renderEnglish, makeGlossaryMap,
    openWordSheet, closeSheet, addMyWord, onlineTranslation,
    normTokens, diffText, renderDiff, speakSlow,
    getMyWords: () => store.get('eng_mywords', [])
  };
})();
