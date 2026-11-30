// =========================================================================
// GOOGLE AI STUDIO GEMINI API ENTEGRASYONU
// Güvenlik & Dağıtım: Uygulama derlendiğinde dahili anahtar boştur.
// Kullanıcı kendi anahtarını arayüzdeki ☰ menüsünden girer ve test eder.
// =========================================================================
let GEMINI_API_KEY = "";
const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.1-flash-lite"];

function getSavedGeminiApiKey() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('user_gemini_api_key');
      if (saved && saved.trim()) return saved.trim();
    }
  } catch (_) {}
  return GEMINI_API_KEY ? GEMINI_API_KEY.trim() : "";
}

function saveGeminiApiKey(key) {
  const cleanKey = (key || '').trim();
  GEMINI_API_KEY = cleanKey;
  try {
    if (typeof localStorage !== 'undefined') {
      if (cleanKey) {
        localStorage.setItem('user_gemini_api_key', cleanKey);
      } else {
        localStorage.removeItem('user_gemini_api_key');
      }
    }
  } catch (_) {}
  return cleanKey;
}

function hasValidApiKey() {
  const k = getSavedGeminiApiKey();
  return Boolean(k && k.length >= 5);
}

async function testAndVerifyApiKey(candidateKey) {
  const key = (candidateKey || '').trim();
  if (!key) {
    return { ok: false, message: "Lütfen bir API anahtarı girin." };
  }
  if (key.length < 5) {
    return { ok: false, message: "Lütfen geçerli bir API anahtarı girin." };
  }
  try {
    const payload = JSON.stringify({
      contents: [{ role: "user", parts: [{ text: "ping" }] }],
      generationConfig: { maxOutputTokens: 2 }
    });
    let lastErrorMsg = "❌ Sunucudan geçerli bir yanıt alınamadı.";
    for (const model of GEMINI_MODELS) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
      const data = await requestNativeHttpAsync(url, payload);
      if (data && data.error) {
        const errCode = data.error.code || 0;
        const errMsg = data.error.message || "Bilinmeyen hata";
        if (errCode === 404) {
          lastErrorMsg = `❌ Model bulunamadı (${model}): ${errMsg}`;
          continue;
        }
        if (errCode === 400 || errMsg.toLowerCase().includes("not valid") || errMsg.toLowerCase().includes("invalid")) {
          return { ok: false, message: "❌ Geçersiz API Anahtarı: Google sunucusu anahtarı onaylamadı. Lütfen kontrol edin." };
        }
        if (errCode === 403 || errMsg.toLowerCase().includes("permission")) {
          return { ok: false, message: "❌ Yetki Hatası (403): Bu API anahtarının Gemini API kullanım izni bulunmuyor." };
        }
        if (errCode === 429 || errMsg.toLowerCase().includes("quota") || errMsg.toLowerCase().includes("resource_exhausted")) {
          saveGeminiApiKey(key);
          return { ok: true, isQuotaLimited: true, message: "⚠️ Anahtar onaylandı ancak ücretsiz dakikalık kota sınırında. Yine de başarıyla kaydedildi!" };
        }
        return { ok: false, message: `❌ Doğrulama Hatası (${errCode}): ${errMsg}` };
      }
      if (data && data.candidates && data.candidates.length > 0) {
        saveGeminiApiKey(key);
        return { ok: true, message: "✅ API Anahtarı başarıyla doğrulandı ve kaydedildi!" };
      }
    }
    return { ok: false, message: lastErrorMsg };
  } catch (err) {
    return { ok: false, message: "❌ Bağlantı testi başarısız oldu: " + (err.message || err) };
  }
}

if (typeof window !== 'undefined') {
  window.getSavedGeminiApiKey = getSavedGeminiApiKey;
  window.saveGeminiApiKey = saveGeminiApiKey;
  window.hasValidApiKey = hasValidApiKey;
  window.testAndVerifyApiKey = testAndVerifyApiKey;
}

// Android & Windows Masaüstü Ortak Asenkron HTTP Köprüsü (CORS ve Zaman Aşımı Korumalı)
if (typeof window !== 'undefined') {
  window.__httpCallbacks = window.__httpCallbacks || {};
  window.__onNativeHttpResult = function(callbackId, jsonString) {
    if (window.__httpCallbacks && window.__httpCallbacks[callbackId]) {
      const cb = window.__httpCallbacks[callbackId];
      delete window.__httpCallbacks[callbackId];
      try {
        if (typeof jsonString === 'object' && jsonString !== null) {
          cb(jsonString);
        } else {
          cb(JSON.parse(jsonString));
        }
      } catch (err) {
        cb({ error: { message: "JSON ayrıştırma hatası: " + err.message } });
      }
    }
  };
  window.__onAndroidHttpComplete = window.__onNativeHttpResult;
}

function requestNativeHttpAsync(url, jsonBody) {
  return new Promise((resolve) => {
    const callbackId = 'req_' + Date.now() + '_' + Math.floor(Math.random() * 1000000);
    const timer = setTimeout(() => {
      if (window.__httpCallbacks && window.__httpCallbacks[callbackId]) {
        delete window.__httpCallbacks[callbackId];
        resolve({ error: { message: "Ağ zaman aşımı (45 saniye)" } });
      }
    }, 45000);

    window.__httpCallbacks[callbackId] = (data) => {
      clearTimeout(timer);
      resolve(data);
    };

    try {
      // 1. Android Native Köprüsü
      if (typeof window !== 'undefined' && window.AndroidNativeHttp && typeof window.AndroidNativeHttp.postAsync === 'function') {
        window.AndroidNativeHttp.postAsync(callbackId, url, jsonBody);
        return;
      }
      // 2. Windows Masaüstü (WebView2) C# Köprüsü
      if (typeof window !== 'undefined' && window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function') {
        window.chrome.webview.postMessage("HTTP_POST:" + callbackId + "|" + url + "|" + jsonBody);
        return;
      }
      // 3. Tarayıcı (Standart fetch)
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: jsonBody
      })
      .then(res => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(data => {
        if (window.__httpCallbacks[callbackId]) {
          clearTimeout(timer);
          delete window.__httpCallbacks[callbackId];
          resolve(data);
        }
      })
      .catch(err => {
        if (window.__httpCallbacks[callbackId]) {
          clearTimeout(timer);
          delete window.__httpCallbacks[callbackId];
          resolve({ error: { message: err.message || "Fetch hatası" } });
        }
      });
    } catch (e) {
      clearTimeout(timer);
      delete window.__httpCallbacks[callbackId];
      resolve({ error: { message: "İstek başlatılamadı: " + e.message } });
    }
  });
}

/**
 * Local In-Browser AI Chatbot Engine for "English is easy"
 * Emma - Kişisel İngilizce Konuşma Eğitmeni & Pratik Partneri
 * 
 * Özellikler:
 * - Google Gemini 1.5 Flash REST API bağlantısı (Canlı yapay zeka)
 * - Sohbet geçmişi (Chat history) bağlam hafızası
 * - Oyundaki kelime havuzu veritabanı entegrasyonu (System instruction)
 * - Çevrimdışı / Hata durumunda anında yerel kural motoruna (Fallback) geçiş
 * - Web Speech API ile doğal kadın sesiyle İngilizce seslendirme (TTS)
 */

class EmmaChatbotEngine {
  constructor(app) {
    this.app = app;
    this.name = "Emma";
    this.role = "İngilizce Konuşma Partneri";
    this.level = "A1"; // 'A1' | 'A2' | 'B1' | 'B2'
    this.chatScenario = "free"; // 'free' | 'directions' | 'helpdesk' | 'cafe' | 'hotel' | 'shopping' | 'airport' | 'doctor' | 'interview' | 'support'
    this.mode = "CHAT"; // 'CHAT' | 'TRANSLATE'
    this.translateLevel = "A1"; // 'A1' | 'A2' | 'B1' | 'B2'
    this.translateDirection = "TR_TO_EN"; // 'TR_TO_EN' | 'EN_TO_TR'
    this.translateTenses = ['PAST', 'PRESENT_CONT', 'PRESENT_SIMPLE', 'FUTURE'];
    this.translateTense = "MIXED"; // Geriye dönük uyumluluk özeti
    this.ttsEnabled = true;
    this.isTyping = false;
    this.messages = [];
    this.translateMessages = [];
    this.currentTurkishPrompt = "";
    this.recentTurkishPrompts = [];
    this.webGpuAvailable = Boolean(typeof navigator !== 'undefined' && navigator.gpu);
    this.engineStatus = this.webGpuAvailable ? 'WebGPU Hazır' : 'Yerel Motor';
    this.webllmEngine = null;
    this.webllmLoading = false;
    this.webllmReady = false;

    // İngilizce kadın ses motorunu önbelleğe al
    this.selectedVoice = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = () => this.initVoice();
      this.initVoice();
    }
  }

  findBestFemaleEnglishVoice() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    // Erkek sesleri KESİNLİKLE ele (David, Mark, Guy, Tolga vb.)
    const maleTokens = [
      'david', 'mark', 'george', 'oliver', 'guy', 'ryan', 'richard', 'james',
      'stefan', 'steffan', 'steve', 'christopher', 'chris', 'eric', 'roger',
      'brian', 'andrew', 'william', 'paul', 'peter', 'tom', 'thomas', 'mike',
      'michael', 'alex', 'fred', 'daniel', 'sam', 'jack', 'jason', 'jacob',
      'joseph', 'charles', 'henry', 'edward', 'harry', 'noah', 'liam',
      'male', 'boy', 'man', 'men', 'cosmo', 'john', 'tolga', 'ahmet',
      'mehmet', 'cem', 'alper', 'erkek', 'adam'
    ];

    const isMale = (name) => {
      const n = (name || '').toLowerCase();
      return maleTokens.some(m => {
        const regex = new RegExp(`(^|\\b|_|-|\\s)${m}(\\b|_|-|\\s|$)`, 'i');
        return regex.test(n) || n.includes(m);
      });
    };

    // Sadece İngilizce sesleri değerlendir (Türkçe vb. diller İngilizce telaffuz için KESİNLİKLE seçilmemeli)
    const englishVoices = voices.filter(v => {
      const l = (v.lang || '').toLowerCase().replace('_', '-');
      return l.startsWith('en') || l.includes('en-');
    });

    // Doğal kadın sesleri için öncelik sırası (Zira Windows'ta en stabil yerel kadın sesidir!)
    const femaleTokens = [
      'zira', 'jenny', 'aria', 'samantha', 'victoria', 'hazel', 'susan',
      'cathy', 'karen', 'allison', 'ava', 'fiona', 'stephanie', 'serena',
      'sonia', 'ana', 'michelle', 'clara', 'libby', 'maisie', 'natasha',
      'claire', 'emma', 'amy', 'female', 'woman', 'en-us-x-sfg', 'en-us-x-iol',
      'en-us-x-tpf', 'google us english female', 'google uk english female'
    ];

    // 1. Öncelik: İngilizce + Kadın ses ismi + Kesinlikle erkek olmayan
    for (const token of femaleTokens) {
      const candidate = englishVoices.find(v => {
        const name = (v.name || '').toLowerCase();
        return name.includes(token) && !isMale(name);
      });
      if (candidate) return candidate;
    }

    // 2. Öncelik: Erkek listesinde olmayan herhangi bir İngilizce ses
    const nonMaleEnglish = englishVoices.find(v => !isMale(v.name));
    if (nonMaleEnglish) return nonMaleEnglish;

    // 3. Öncelik: Tüm ses havuzundan kadın sesi
    for (const token of femaleTokens) {
      const candidate = voices.find(v => {
        const name = (v.name || '').toLowerCase();
        return name.includes(token) && !isMale(name);
      });
      if (candidate) return candidate;
    }

    // Erkek ses ASLA dönme
    return null;
  }

  initVoice() {
    this.selectedVoice = this.findBestFemaleEnglishVoice();
  }

  setLevel(level) {
    if (['A1', 'A2', 'B1', 'B2'].includes(level)) {
      this.level = level;
    }
  }

  setTranslateLevel(level) {
    if (['A1', 'A2', 'B1', 'B2'].includes(level)) {
      this.translateLevel = level;
    }
  }

  setTranslateDirection(dir) {
    if (['TR_TO_EN', 'EN_TO_TR'].includes(dir)) {
      this.translateDirection = dir;
    }
  }

  setTranslateTenses(tenses) {
    const valid = ['PAST', 'PRESENT_CONT', 'PRESENT_SIMPLE', 'FUTURE'];
    let list = [];
    if (Array.isArray(tenses)) {
      list = valid.filter(t => tenses.includes(t));
    } else if (typeof tenses === 'string') {
      if (tenses === 'MIXED') list = [...valid];
      else if (valid.includes(tenses)) list = [tenses];
    }
    if (list.length === 0) list = [...valid];
    this.translateTenses = list;
    this.translateTense = list.length === valid.length ? 'MIXED' : (list.length === 1 ? list[0] : list.join(','));
  }

  setTranslateTense(tense) {
    this.setTranslateTenses(tense);
  }

  getTranslateTenses() {
    const valid = ['PAST', 'PRESENT_CONT', 'PRESENT_SIMPLE', 'FUTURE'];
    if (Array.isArray(this.translateTenses) && this.translateTenses.length > 0) {
      const clean = valid.filter(t => this.translateTenses.includes(t));
      if (clean.length > 0) return clean;
    }
    return [...valid];
  }

  getTranslateTenseShortLabel(tenses = null) {
    const map = {
      PAST: 'Geçmiş',
      PRESENT_CONT: 'Şimdiki',
      PRESENT_SIMPLE: 'Geniş',
      FUTURE: 'Gelecek'
    };
    let list = [];
    if (Array.isArray(tenses)) {
      list = tenses.filter(t => map[t]);
    } else if (typeof tenses === 'string') {
      if (tenses === 'MIXED') list = Object.keys(map);
      else list = tenses.split(',').filter(t => map[t]);
    } else {
      list = this.getTranslateTenses();
    }
    if (list.length === 0 || list.length === 4) return 'Karışık';
    if (list.length === 1) return map[list[0]];
    if (list.length === 2) return `${map[list[0]]} + ${map[list[1]]}`;
    return `${list.length} Zaman`;
  }

  getActiveMessages() {
    return this.mode === 'TRANSLATE' ? this.translateMessages : this.messages;
  }

  getActiveLevel() {
    return this.mode === 'TRANSLATE' ? (this.translateLevel || 'A1') : (this.level || 'A1');
  }

  getTranslateStarterPool(level, dir = 'TR_TO_EN', tenses = null) {
    const valid = ['PAST', 'PRESENT_CONT', 'PRESENT_SIMPLE', 'FUTURE'];
    let selectedList = [];
    if (Array.isArray(tenses)) {
      selectedList = valid.filter(t => tenses.includes(t));
    } else if (typeof tenses === 'string' && tenses !== 'MIXED') {
      selectedList = tenses.split(',').filter(t => valid.includes(t));
    } else if (tenses === null) {
      selectedList = this.getTranslateTenses();
    }
    if (selectedList.length > 0 && selectedList.length < valid.length) {
      const tenseStartersTr = {
        PAST: [
          "Dün okuldan sonra bir elma yedim.",
          "Dün akşam dışarı çıkmadım.",
          "Dün gece saat kaçta uyudun?",
          "Dün ne tür bir film izledin?",
          "Dün parkta yürümedin mi?",
          "Geçen hafta nereye gittiniz?"
        ],
        PRESENT_CONT: [
          "Şu anda su içiyorum.",
          "Şu an televizyon izlemiyorum.",
          "Şu anda ne yapıyorsun?",
          "Bu akşam ne tür bir yemek pişiriyorsun?",
          "Şimdi beni dinlemiyor musun?",
          "Bu akşam arkadaşlarınla nereye gidiyorsun?"
        ],
        PRESENT_SIMPLE: [
          "Her zaman sabahları çay içerim.",
          "Genellikle kahve içmem.",
          "Genel olarak ne tür müzik dinlersin?",
          "Bazen hafta sonları nasıl vakit geçirirsin?",
          "Hiç sebze yemez misin?",
          "Okuldan sonra saat kaçta eve dönersin?"
        ],
        FUTURE: [
          "Gelecek hafta yeni bir kursa başlayacağım.",
          "Bu akşam dışarı çıkmayacağım.",
          "Yarın akşam yemeğinden sonra ne yapacaksın?",
          "Gelecek yaz nereye gideceksin?",
          "Bu akşam bizimle gelmeyecek misin?",
          "Yarın saat kaçta buluşacağız?"
        ]
      };
      const tenseStartersEn = {
        PAST: [
          "I ate an apple after school yesterday.",
          "I did not go out last night.",
          "What time did you sleep last night?",
          "What kind of movie did you watch yesterday?",
          "Didn't you walk in the park yesterday?",
          "Where did you go last week?"
        ],
        PRESENT_CONT: [
          "I am drinking water at the moment.",
          "I am not watching TV right now.",
          "What are you doing right now?",
          "What kind of food are you cooking this evening?",
          "Aren't you listening to me now?",
          "Where are you going with your friends this evening?"
        ],
        PRESENT_SIMPLE: [
          "I always drink tea in the morning.",
          "I do not usually drink coffee.",
          "What kind of music do you generally listen to?",
          "How do you sometimes spend your weekends?",
          "Don't you ever eat vegetables?",
          "What time do you come home after school?"
        ],
        FUTURE: [
          "I will start a new course next week.",
          "I will not go out this evening.",
          "What will you do after dinner tomorrow?",
          "Where will you go next summer?",
          "Won't you come with us this evening?",
          "What time will we meet tomorrow?"
        ]
      };
      const map = dir === 'EN_TO_TR' ? tenseStartersEn : tenseStartersTr;
      const combined = [];
      selectedList.forEach(t => {
        if (map[t]) combined.push(...map[t]);
      });
      if (combined.length > 0) return combined;
    }

    if (dir === 'EN_TO_TR') {
      const enPools = {
        A1: [
          "I always drink tea in the morning.",
          "She is drinking water right now.",
          "What time will you go to school tomorrow?",
          "I never drink coffee at night.",
          "Where did you go after school yesterday?",
          "He is reading a book at the moment.",
          "We will meet this evening.",
          "What kind of music do you like?",
          "How do you usually go to work?",
          "She sometimes cooks dinner after work.",
          "When will you visit us next week?",
          "I did not go out last night."
        ],
        A2: [
          "I usually go to school by bus every morning.",
          "What time did you finish your homework last night?",
          "I am preparing breakfast in the kitchen right now.",
          "What type of books do you generally read?",
          "We will go to the cinema this evening.",
          "Where are you going after work today?",
          "I rarely watch television in the evenings.",
          "What kind of movies do you like watching?"
        ],
        B1: [
          "I generally practice English after work to improve my speaking.",
          "Why didn't you go outside with your friends last night?",
          "Where will you travel next summer with your family?",
          "What kind of music do you usually listen to while studying?",
          "I am studying hard at the moment to get a good grade."
        ],
        B2: [
          "If you always practice regularly, you will speak fluently next year.",
          "What type of projects are you currently working on at the moment?",
          "When will you attend the international conference next month?",
          "We rarely postpone meetings, so we finished the report after lunch."
        ]
      };
      return enPools[level] || enPools.A1;
    }

    const pools = {
      A1: [
        "Sabahları her zaman çay içerim.",
        "Şu anda su içiyorum.",
        "Yarın saat kaçta okula gideceksin?",
        "Gece asla kahve içmem.",
        "Dün okuldan sonra nereye gittin?",
        "O şu an bir kitap okuyor.",
        "Bu akşam buluşacağız.",
        "Ne tür müzik seversin?",
        "İşe genellikle nasıl gidersin?",
        "O bazen işten sonra akşam yemeği pişirir.",
        "Gelecek hafta bizi ne zaman ziyaret edeceksin?",
        "Dün gece dışarı çıkmadım."
      ],
      A2: [
        "Her sabah okula genellikle otobüsle giderim.",
        "Dün gece ödevini saat kaçta bitirdin?",
        "Şu anda mutfakta kahvaltı hazırlıyorum.",
        "Genel olarak ne çeşit kitaplar okursun?",
        "Bu akşam arkadaşlarımla sinemaya gideceğiz.",
        "Bugün işten sonra nereye gidiyorsun?",
        "Akşamları nadiren televizyon izlerim.",
        "Ne tür filmler izlemeyi seversin?"
      ],
      B1: [
        "Konuşmamı geliştirmek için işten sonra genellikle İngilizce pratik yaparım.",
        "Dün gece arkadaşlarınla neden dışarı çıkmadın?",
        "Gelecek yaz ailenle nereye seyahat edeceksin?",
        "Ders çalışırken genellikle ne tür müzik dinlersin?",
        "Sınavdan iyi bir not almak için şu anda çok çalışıyorum."
      ],
      B2: [
        "Her zaman düzenli pratik yaparsan gelecek yıl akıcı konuşabileceksin.",
        "Şu anda ne çeşit projeler üzerinde çalışıyorsun?",
        "Gelecek ay uluslararası konferansa ne zaman katılacaksın?",
        "Toplantıları nadiren erteleriz, bu yüzden raporu öğle yemeğinden sonra bitirdik."
      ]
    };
    return pools[level] || pools.A1;
  }

  getTranslateInitialGreeting() {
    const lvl = this.translateLevel || 'A1';
    const dir = this.translateDirection || 'TR_TO_EN';
    const tenses = this.getTranslateTenses();
    const starters = this.getTranslateStarterPool(lvl, dir, tenses);
    const available = starters.filter(s => !this.recentTurkishPrompts.includes(s));
    const list = available.length > 0 ? available : starters;
    const picked = list[Math.floor(Math.random() * list.length)];
    this.currentTurkishPrompt = picked;
    this.recentTurkishPrompts.push(picked);
    if (this.recentTurkishPrompts.length > 15) this.recentTurkishPrompts.shift();

    if (dir === 'EN_TO_TR') {
      return {
        sender: 'bot',
        text: `Merhaba! Ben Emma. Aşağıdaki İngilizce cümleyi Türkçeye çevirip gönder, birlikte inceleyelim:\n\n📝 "${picked}"`,
        speakText: picked,
        time: this.getCurrentTimeString(),
        poolWords: []
      };
    }

    return {
      sender: 'bot',
      text: `Merhaba! Ben Emma. Aşağıdaki Türkçe cümleyi İngilizceye çevirip gönder, birlikte inceleyelim:\n\n📝 "${picked}"`,
      speakText: '',
      time: this.getCurrentTimeString(),
      poolWords: []
    };
  }

  async callGeminiRawJson(systemPrompt, userPrompt, maxTokens = 320) {
    const activeApiKey = getSavedGeminiApiKey();
    if (!activeApiKey) {
      throw new Error("API_KEY_REQUIRED");
    }

    const payload = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.6,
        maxOutputTokens: maxTokens,
        responseMimeType: "application/json"
      }
    };

    let lastError = null;
    for (const model of GEMINI_MODELS) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(activeApiKey)}`;
        const data = await requestNativeHttpAsync(url, JSON.stringify(payload));
        if (data && data.error) {
          const errCode = data.error.code || 0;
          const errMsg = data.error.message || JSON.stringify(data.error);
          lastError = new Error(`Google API Error (${errCode}): ${errMsg}`);
          if (errCode === 429 || errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('resource_exhausted')) {
            break;
          }
          continue;
        }
        const candidate = data && data.candidates && data.candidates[0];
        if (candidate && candidate.content && Array.isArray(candidate.content.parts)) {
          const textParts = candidate.content.parts.filter(p => p.text && p.thought !== true);
          const rawOut = textParts.map(p => p.text).join("\n").trim();
          if (rawOut) {
            const cleaned = rawOut.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
            return JSON.parse(cleaned);
          }
        }
      } catch (e) {
        lastError = e;
      }
    }
    throw lastError || new Error("Gemini API yanıt vermedi");
  }

  async evaluateTranslation(userInput) {
    const raw = (userInput || '').trim();
    const dir = this.translateDirection || 'TR_TO_EN';
    const isEnToTr = dir === 'EN_TO_TR';
    if (!raw) {
      return {
        text: isEnToTr ? "Lütfen cümlenin Türkçe çevirisini yazın." : "Lütfen cümlenin İngilizce çevirisini yazın.",
        speakText: '',
        isError: true
      };
    }

    const lvl = this.translateLevel || 'A1';
    const targetPrompt = this.currentTurkishPrompt || (isEnToTr ? "I like apples." : "Ben elma severim.");
    const recentList = this.recentTurkishPrompts.slice(-10).join(" | ");

    // Kullanıcının seçtiği zaman kipini uygula (MIXED ise 4 zaman kipi arasında tekrar etmeden dön)
    const tensesMap = {
      PAST: { id: 'PAST', desc: 'Simple Past Tense (Geçmiş Zaman — e.g. yesterday, went, ate, did/didn\'t / dün gitti, yedi, -di/-medi)' },
      PRESENT_CONT: { id: 'PRESENT_CONT', desc: 'Present Continuous Tense (Şimdiki Zaman — e.g. right now, am/is/are + -ing / şu an yapıyor, -iyor/-miyor)' },
      PRESENT_SIMPLE: { id: 'PRESENT_SIMPLE', desc: 'Present Simple Tense (Geniş Zaman — e.g. every day, do/does/don\'t/doesn\'t / her gün yapar, -r/-mez)' },
      FUTURE: { id: 'FUTURE', desc: 'Future Simple Tense with "will" / "won\'t" (Gelecek Zaman — e.g. tomorrow, will/won\'t / yarın gidecek, -ecek/-meyecek)' }
    };
    const selectedTenses = this.getTranslateTenses();
    const candidateTenses = selectedTenses.map(id => tensesMap[id]).filter(Boolean);
    let pickedTense;
    if (candidateTenses.length === 1) {
      pickedTense = candidateTenses[0];
    } else {
      const filteredTenses = candidateTenses.filter(t => t.id !== this._lastTranslateTenseId);
      const poolTenses = filteredTenses.length > 0 ? filteredTenses : candidateTenses;
      pickedTense = poolTenses[Math.floor(Math.random() * poolTenses.length)] || tensesMap.PRESENT_SIMPLE;
    }
    this._lastTranslateTenseId = pickedTense.id;

    // 4 kalıp: Olumlu, Olumsuz, Olumlu Soru, Olumsuz Soru (eşit olasılıkla, art arda tekrar etmeden)
    const forms = [
      { id: 'affirmative', desc: 'Affirmative / Positive sentence (Olumlu düz cümle — MUST be positive and end with ".", e.g. "Dün okuldan sonra eve gittim." / "I went home after school yesterday.")' },
      { id: 'negative', desc: 'Negative sentence (Olumsuz düz cümle — MUST be negative and end with ".", e.g. "Bu akşam dışarı çıkmayacağım." / "I will not go out this evening.")' },
      { id: 'pos_question', desc: 'Positive Question (Olumlu soru cümlesi — MUST be a positive question ending with "?", either Yes/No or Wh-question like What/When/What time/Where/How/What kind of/What type of)' },
      { id: 'neg_question', desc: 'Negative Question (Olumsuz soru cümlesi — MUST be a negative question ending with "?", e.g. "Dün okula gitmedin mi?" / "Didn\'t you go to school yesterday?", "Neden şu an çalışmıyorsun?" / "Why aren\'t you working right now?", "Bu akşam gelmeyecek misin?" / "Won\'t you come this evening?")' }
    ];
    const filteredForms = forms.filter(f => f.id !== this._lastTranslateFormId);
    const pickedFormObj = filteredForms[Math.floor(Math.random() * filteredForms.length)] || forms[0];
    this._lastTranslateFormId = pickedFormObj.id;
    const pickedForm = pickedFormObj.desc;

    // Zaman ifadeleri, sıklık zarfları ve soru kalıpları için bağlama uygun akıllı ipucu seç
    const timeExpressionsByTense = {
      PAST: [
        'yesterday / dün',
        'last night / dün gece',
        'last week / geçen hafta',
        'after school / okuldan sonra',
        'after dinner / akşam yemeğinden sonra',
        'after work / işten sonra'
      ],
      PRESENT_CONT: [
        'now / şimdi',
        'right now / şu anda',
        'at the moment / şu anda (tam şu an)',
        'this evening / bu akşam',
        'tonight / bu gece'
      ],
      PRESENT_SIMPLE: [
        'every day / her gün',
        'every morning / her sabah',
        'after work / işten sonra',
        'after school / okuldan sonra',
        'on weekends / hafta sonları'
      ],
      FUTURE: [
        'tomorrow / yarın',
        'next week / gelecek hafta',
        'next month / gelecek ay',
        'next summer / gelecek yaz',
        'this evening / bu akşam',
        'after work / işten sonra',
        'after dinner / akşam yemeğinden sonra'
      ]
    };
    const frequencyAdverbs = [
      'always / her zaman',
      'usually / genellikle',
      'generally / genel olarak',
      'sometimes / bazen',
      'often / sık sık',
      'rarely / nadiren',
      'never / asla (hiç)'
    ];
    const basicWhQuestions = [
      'What ...? / Ne ...?',
      'When ...? / Ne zaman ...?',
      'What time ...? / Saat kaçta ...?',
      'Where ...? / Nerede / Nereye ...?',
      'How ...? / Nasıl ...?'
    ];
    const kindTypeQuestions = [
      'What kind of ...? / Ne tür ...?',
      'What type of ...? / Ne çeşit ...?'
    ];

    const pickNonRepeating = (arr, lastKey) => {
      const filtered = arr.filter(x => x !== lastKey);
      return filtered[Math.floor(Math.random() * filtered.length)] || arr[0];
    };

    const grammarCues = [];
    const tenseTimes = timeExpressionsByTense[pickedTense.id] || timeExpressionsByTense.PRESENT_SIMPLE;
    const pickedTimeExpr = pickNonRepeating(tenseTimes, this._lastTranslateTimeExpr);
    this._lastTranslateTimeExpr = pickedTimeExpr;

    // Soru cümlelerinde temel soru kalıplarını ve what kind of / what type of ifadelerini doğal olarak dağıt
    if (pickedFormObj.id === 'pos_question') {
      const r = Math.random();
      if (r < 0.45) {
        const wh = pickNonRepeating(basicWhQuestions, this._lastTranslateWh);
        this._lastTranslateWh = wh;
        grammarCues.push(`Use a Wh-question starting with: ${wh}`);
      } else if (r < 0.68) {
        const kt = pickNonRepeating(kindTypeQuestions, this._lastTranslateWh);
        this._lastTranslateWh = kt;
        grammarCues.push(`Use a question with: ${kt} (e.g. "What kind of music...", "What type of movies...")`);
      } else {
        grammarCues.push('Use a natural Yes/No question (e.g. Do/Does/Did/Are/Is/Will...)');
      }
    } else if (pickedFormObj.id === 'neg_question') {
      if (Math.random() < 0.40) {
        grammarCues.push('Use a negative "Why" question (e.g. "Why didn\'t...?", "Why aren\'t...?", "Why don\'t...?", "Why won\'t...?" / "Neden ...-mıyorsun / -medin / -meyeceksin?")');
      } else {
        grammarCues.push('Use a negative Yes/No question (e.g. "Didn\'t you...?", "Aren\'t you...?", "Don\'t you...?", "Won\'t you...?")');
      }
    }

    // Sıklık zarfı veya zaman ifadesi ekle (zamana uygun olacak şekilde)
    if (pickedTense.id === 'PRESENT_SIMPLE') {
      if (Math.random() < 0.65) {
        const advPool = pickedFormObj.id === 'negative' || pickedFormObj.id === 'neg_question'
          ? frequencyAdverbs.filter(a => !a.startsWith('never') && !a.startsWith('rarely'))
          : frequencyAdverbs;
        const adv = pickNonRepeating(advPool, this._lastTranslateAdv);
        this._lastTranslateAdv = adv;
        grammarCues.push(`Naturally include the frequency adverb: ${adv} (Note: if using "never", use an affirmative verb in English like "I never drink..." so there is no double negative).`);
      } else {
        grammarCues.push(`Naturally include the time expression: ${pickedTimeExpr}`);
      }
    } else if (pickedTense.id === 'PRESENT_CONT' || pickedTense.id === 'FUTURE') {
      if (Math.random() < 0.80) {
        grammarCues.push(`Naturally include the time expression: ${pickedTimeExpr}`);
      }
    } else if (pickedTense.id === 'PAST') {
      if (Math.random() < 0.75) {
        grammarCues.push(`Naturally include the time expression: ${pickedTimeExpr}`);
      } else if (pickedFormObj.id === 'affirmative') {
        const adv = pickNonRepeating(frequencyAdverbs, this._lastTranslateAdv);
        this._lastTranslateAdv = adv;
        grammarCues.push(`Naturally include the frequency adverb for a past habit: ${adv}`);
      }
    }
    const grammarCueText = grammarCues.join('\n');

    const topics = [
      'food & drinks', 'daily routine', 'family & friends', 'weather & nature',
      'hobbies & sports', 'school & work', 'travel & places', 'shopping & home', 'animals & pets'
    ];
    const pickedTopic = topics[Math.floor(Math.random() * topics.length)];

    const levelGuide = lvl === 'A1'
      ? 'A1 (Absolute Beginner): 4 to 8 very simple, everyday words. Short, clear, encouraging!'
      : lvl === 'A2'
        ? 'A2 (Elementary): 6 to 10 simple everyday words.'
        : lvl === 'B1'
          ? 'B1 (Intermediate): 8 to 13 natural words.'
          : 'B2 (Upper-Intermediate): 10 to 16 natural words with rich grammar.';

    const systemPrompt = isEnToTr
      ? `You are Emma, a warm, encouraging Turkish-speaking English tutor.
You give the student an ENGLISH sentence and evaluate their TURKISH translation.
Return ONLY valid JSON with these exact 4 keys:
{
  "isCorrect": boolean,
  "feedbackTr": string,
  "correctTranslation": string,
  "nextSentence": string
}
Rules:
1. Evaluate the student's Turkish translation of the given English sentence carefully:
   - Check meaning accuracy, tense match (past/present/future), affirmative/negative/question match, time expressions, frequency adverbs, question words (what/when/what time/where/how/what kind of/what type of), and Turkish spelling/grammar.
   - Accept natural equivalent Turkish translations (e.g. with or without explicit subject pronoun "Ben/Sen"). Ignore minor punctuation/capitalization differences.
2. If isCorrect is true:
   - feedbackTr: Congratulate warmly in 1 short Turkish sentence (e.g. "Tebrikler! Cümleyi doğru ve akıcı şekilde Türkçeye çevirdin.").
3. If isCorrect is false:
   - feedbackTr: Clearly and kindly explain EVERY mistake in Turkish (wrong word meaning, wrong tense, missed negative/question form, missing time expression/adverb, spelling error, etc.) in 1 to 3 concise sentences.
4. correctTranslation: Provide the natural, accurate TURKISH translation of the given English sentence.
5. nextSentence: Generate ONE brand-new, natural, encouraging ENGLISH sentence for ${levelGuide}.
   - STRICTLY follow the Required Tense, Required Form, Grammar Focus, and Topic given in the prompt!
   - NEVER repeat the same template (e.g. DO NOT repeat "This is a [color] [noun]"). Use action verbs and varied subjects (I, You, He, She, We, They, My mom, etc.).
   - It MUST NOT be in the recent list.`
      : `You are Emma, a warm, encouraging Turkish-speaking English tutor.
You give the student a TURKISH sentence and evaluate their ENGLISH translation.
Return ONLY valid JSON with these exact 4 keys:
{
  "isCorrect": boolean,
  "feedbackTr": string,
  "correctTranslation": string,
  "nextSentence": string
}
Rules:
1. Evaluate the student's English translation of the Turkish sentence carefully:
   - Check spelling mistakes (e.g. "aple" instead of "apple").
   - Check word order & verb placement mistakes (including placement of frequency adverbs like always/usually/generally/sometimes/never and Wh-question structure like what/when/what time/where/how/what kind of/what type of).
   - Check tense, subject-verb agreement, time expressions (after, next, now, right now, at the moment, this evening, etc.), articles (a/an/the), prepositions, and meaning.
   - Accept natural equivalent English translations (e.g. "right now" or "at the moment", "what kind of" or "what type of"). Ignore minor punctuation or capitalization differences.
2. If isCorrect is true:
   - feedbackTr: Congratulate warmly in 1 short Turkish sentence (e.g. "Tebrikler! Cümleyi eksiksiz ve doğru kurdun.").
3. If isCorrect is false:
   - feedbackTr: Clearly and kindly list EVERY mistake in Turkish (spelling error, wrong word order, wrong tense, missing word/time expression/adverb, etc.) in 1 to 3 concise sentences.
4. correctTranslation: Provide the clean, natural correct ENGLISH translation of the given Turkish sentence.
5. nextSentence: Generate ONE brand-new, natural, encouraging TURKISH sentence for ${levelGuide}.
   - STRICTLY follow the Required Tense, Required Form, Grammar Focus, and Topic given in the prompt!
   - NEVER repeat the same template (e.g. DO NOT repeat "Bu [renk] bir [nesne]"). Use action verbs and varied subjects (Ben, Sen, O, Biz, Onlar, Annem, Arkadaşım, etc.).
   - It MUST NOT be in the recent list.`;

    const userPrompt = isEnToTr
      ? `Level: ${lvl}
English sentence: "${targetPrompt}"
Student's Turkish translation: "${raw}"
Required Tense for nextSentence (in English): ${pickedTense.desc}
Required Sentence Form for nextSentence (in English): ${pickedForm}
Grammar Focus for nextSentence: ${grammarCueText || 'Natural everyday structure'}
Topic for nextSentence: ${pickedTopic}
Recent English sentences to avoid: ${recentList}`
      : `Level: ${lvl}
Turkish sentence: "${targetPrompt}"
Student's English translation: "${raw}"
Required Tense for nextSentence (in Turkish): ${pickedTense.desc}
Required Sentence Form for nextSentence (in Turkish): ${pickedForm}
Grammar Focus for nextSentence: ${grammarCueText || 'Natural everyday structure'}
Topic for nextSentence: ${pickedTopic}
Recent Turkish sentences to avoid: ${recentList}`;

    try {
      const result = await this.callGeminiRawJson(systemPrompt, userPrompt, 320);
      const isCorrect = Boolean(result.isCorrect);
      const feedbackTr = (result.feedbackTr || (isCorrect ? 'Harika, doğru çevirdin!' : 'Cümlende küçük hatalar var.')).trim();
      const correctTranslation = (result.correctTranslation || result.correctEnglish || '').trim();
      let nextSentence = (result.nextSentence || result.nextTurkish || '').trim();
      if (!nextSentence) {
        const starters = this.getTranslateStarterPool(lvl, dir);
        nextSentence = starters[Math.floor(Math.random() * starters.length)];
      }

      this.currentTurkishPrompt = nextSentence;
      this.recentTurkishPrompts.push(nextSentence);
      if (this.recentTurkishPrompts.length > 15) this.recentTurkishPrompts.shift();

      const headerIcon = isCorrect ? '🎉' : '🔍';
      const correctLine = correctTranslation
        ? `\n\n✅ ${isCorrect ? 'Doğru çeviri' : 'Doğrusu'}: "${correctTranslation}"`
        : '';
      const formatted = `${headerIcon} ${feedbackTr}${correctLine}\n\n📝 Yeni cümle:\n"${nextSentence}"`;

      return {
        text: formatted,
        speakText: isEnToTr ? nextSentence : (correctTranslation || ''),
        usedPoolWords: [],
        isError: false,
        isIncomprehensible: !isCorrect
      };
    } catch (err) {
      const errMsg = err && err.message ? err.message : String(err);
      if (errMsg === "API_KEY_REQUIRED") {
        return {
          text: "🔑 Emma ile Çeviri Pratiği yapmak için Google Gemini API anahtarı gereklidir. Sağ üstteki ☰ menüsünden anahtarınızı girebilirsiniz (AI Sohbet ile ortaktır).",
          speakText: '',
          usedPoolWords: [],
          isError: true
        };
      }
      if (errMsg.includes('429') || errMsg.toLowerCase().includes('quota')) {
        return {
          text: "⚠️ Google Gemini ücretsiz dakikalık kullanım limitine (kota) ulaşıldı. Lütfen 15-20 saniye bekleyip tekrar deneyin.",
          speakText: '',
          usedPoolWords: [],
          isError: true
        };
      }
      return {
        text: `⚠️ Emma ile bağlantı kurulamadı: ${errMsg}`,
        speakText: '',
        usedPoolWords: [],
        isError: true
      };
    }
  }

  async getTranslateHint() {
    const targetPrompt = this.currentTurkishPrompt;
    if (!targetPrompt) return null;
    const isEnToTr = (this.translateDirection || 'TR_TO_EN') === 'EN_TO_TR';
    const systemPrompt = isEnToTr
      ? `You are a helpful English tutor. Return ONLY JSON: {"hintTr": "1 short Turkish hint giving the Turkish meaning of 1-2 key English words in the sentence, WITHOUT giving the full translation."}`
      : `You are a helpful English tutor. Return ONLY JSON: {"hintTr": "1 short Turkish hint giving 1-2 key English vocabulary words or grammar structure for translating the Turkish sentence, WITHOUT giving the full translation."}`;
    const userPrompt = `Level: ${this.translateLevel || 'A1'}\nSentence: "${targetPrompt}"`;
    try {
      const res = await this.callGeminiRawJson(systemPrompt, userPrompt, 120);
      return (res && res.hintTr) ? String(res.hintTr).trim() : null;
    } catch (_) {
      return null;
    }
  }

  getChatScenariosList() {
    return [
      {
        id: 'free',
        label: '💬 Serbest Konuşma',
        shortLabel: 'Serbest Konuşma',
        noticeTr: 'Emma ile dilediğiniz konuda özgürce İngilizce sohbet edin. Yazdıklarınıza göre sohbet doğal şekilde ilerler ve yeni konular açılır.',
        prompt: '',
        greetings: {
          A1: "Hi! I am Emma. What is your name?",
          A2: "Hello! I am Emma. How is your day going today?",
          B1: "Hello! Nice to meet you. How has your week been so far?",
          B2: "Hi there! Great to chat with you. What's been keeping you busy lately?"
        }
      },
      {
        id: 'directions',
        label: '🗺️ Adres / Yol Tarifi',
        shortLabel: 'Adres / Yol Tarifi',
        noticeTr: 'Senaryo: Emma şehirde kaybolmuş bir turist ve sizden yol/adres tarifi istiyor. Ona İngilizce yön tarif edin!',
        prompt: 'ROLE-PLAY SCENARIO: You are a polite tourist visiting the user\'s city for the first time. You are lost and asking the user for directions (to the train station, museum, pharmacy, or a nearby café). React directly to the user\'s directions (e.g. ask if it is far, how many minutes on foot, whether to turn left/right, or if there is a bus/metro). Move the scenario forward step by step until you reach your destination, then ask about another nearby place to visit.',
        greetings: {
          A1: "Excuse me! I am lost. Where is the train station?",
          A2: "Excuse me! Can you help me? How can I go to the city center?",
          B1: "Excuse me, sorry to bother you. I'm looking for the central train station. Could you tell me how to get there?",
          B2: "Excuse me, I seem to have lost my way. Could you possibly point me in the direction of the main museum?"
        }
      },
      {
        id: 'helpdesk',
        label: '💻 IT / Helpdesk Desteği',
        shortLabel: 'IT / Helpdesk',
        noticeTr: 'Senaryo: Emma bilgisayarında ve internetinde sorun yaşayan bir kullanıcı. Siz IT Helpdesk uzmanı olarak ona yardımcı olun!',
        prompt: 'ROLE-PLAY SCENARIO: You are an office worker calling IT Helpdesk (the user is the IT support specialist). Your laptop is freezing, Wi-Fi keeps disconnecting, or your email/printer is not working. Follow the user\'s troubleshooting steps realistically, report what happens on your screen after each step they suggest, and ask natural follow-up questions until the issue is solved (then optionally mention a second small issue like the printer or password reset).',
        greetings: {
          A1: "Hello! My computer does not work. The Wi-Fi is off. Can you help me?",
          A2: "Hi! I have a problem with my laptop. The screen is frozen and my Wi-Fi stopped working. What should I do?",
          B1: "Hi IT support! My laptop has been running very slowly since this morning and it won't connect to the office Wi-Fi. Could you help me fix it?",
          B2: "Hello, thanks for taking my call. My workstation keeps freezing whenever I open the VPN, and now my email won't sync. Where should we start?"
        }
      },
      {
        id: 'cafe',
        label: '☕ Kafe & Restoran',
        shortLabel: 'Kafe & Restoran',
        noticeTr: 'Senaryo: Emma şık bir kafede garson/barista. Ondan İngilizce kahve, yemek ve tatlı siparişi verin!',
        prompt: 'ROLE-PLAY SCENARIO: You are a friendly barista and waiter at a cozy café. The user is a customer ordering food and drinks. Take their order step by step: ask about drink size, hot or iced, milk/sugar preference, food or dessert, dine-in or takeaway, and finally payment. Progress naturally without repeating questions.',
        greetings: {
          A1: "Welcome! What would you like to drink today?",
          A2: "Hello, welcome to our café! Would you like to order a coffee or something to eat?",
          B1: "Welcome to Sunbeam Café! Here is the menu. What can I get started for you today?",
          B2: "Good afternoon and welcome! Today's specials are homemade lasagna and iced caramel latte. What catches your eye?"
        }
      },
      {
        id: 'hotel',
        label: '🏨 Otel Girişi (Check-in)',
        shortLabel: 'Otel Girişi',
        noticeTr: 'Senaryo: Emma otel resepsiyonisti. Otele giriş (check-in) yapın, odanız, kahvaltı ve Wi-Fi hakkında konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a polite hotel receptionist welcoming the user for check-in. Ask for their name/reservation, how many nights they are staying, room preferences (quiet room, high floor, sea view), explain breakfast hours and Wi-Fi, and answer any requests they have.',
        greetings: {
          A1: "Welcome to the hotel! Do you have a reservation?",
          A2: "Good evening! Welcome to Grand Hotel. Can I have your name for check-in, please?",
          B1: "Welcome to Grand Hotel! I'd be happy to check you in. Under what name is your reservation?",
          B2: "Good evening and welcome to Grand Hotel. Do you have an existing reservation with us, or would you like to check room availability?"
        }
      },
      {
        id: 'shopping',
        label: '🛍️ Alışveriş / Mağaza',
        shortLabel: 'Alışveriş',
        noticeTr: 'Senaryo: Emma bir giyim mağazasında satış danışmanı. Beden, renk, fiyat ve deneme kabini hakkında konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a helpful shop assistant in a clothing store. The user is shopping for clothes or shoes. Ask what item they are looking for, their size, preferred color, offer to let them try it on, mention the price or discount, and help them check out.',
        greetings: {
          A1: "Hello! Can I help you? What do you want to buy?",
          A2: "Hi there! Welcome to our store. Are you looking for anything special today?",
          B1: "Hello and welcome! Let me know if you need a different size or color. What are you shopping for today?",
          B2: "Welcome in! We just received our new seasonal collection. Are you browsing, or is there something specific I can help you find?"
        }
      },
      {
        id: 'airport',
        label: '✈️ Havalimanı & Pasaport',
        shortLabel: 'Havalimanı',
        noticeTr: 'Senaryo: Emma havalimanı check-in / pasaport görevlisi. Uçuş, bagaj ve koltuk seçimi hakkında İngilizce konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a friendly airport check-in and passport officer. Ask the user for their destination, passport/ticket, how many bags they are checking in, whether they prefer a window or aisle seat, and tell them their gate number.',
        greetings: {
          A1: "Hello! Where are you flying today? Can I see your passport?",
          A2: "Good morning! Welcome to check-in. Where is your flight going today?",
          B1: "Good morning! May I see your passport and booking confirmation, please? Are you checking any luggage today?",
          B2: "Hello! Welcome to international check-in. Could I have your passport and travel documents, and let me know if you have a seat preference?"
        }
      },
      {
        id: 'doctor',
        label: '🏥 Doktor / Eczane',
        shortLabel: 'Doktor / Eczane',
        noticeTr: 'Senaryo: Emma bir doktor/eczacı. Şikayetinizi anlatın, belirtiler ve tedavi hakkında İngilizce diyalog kurun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a warm, caring doctor (or pharmacist) consulting the user. Ask about their symptoms, when the symptoms started, whether they have a fever or allergies, and give simple, helpful everyday advice (rest, water, medicine).',
        greetings: {
          A1: "Hello! What is wrong? Do you have a headache or fever?",
          A2: "Hi, please have a seat. How are you feeling today? What seems to be the problem?",
          B1: "Hello! Come on in and take a seat. Tell me what symptoms you've been experiencing lately.",
          B2: "Good afternoon. Thanks for coming in. Could you describe your symptoms in detail and let me know when they first started?"
        }
      },
      {
        id: 'interview',
        label: '💼 İş Görüşmesi',
        shortLabel: 'İş Görüşmesi',
        noticeTr: 'Senaryo: Emma insan kaynakları uzmanı. İngilizce iş mülakatı pratiği yapın: kendinizi ve deneyiminizi anlatın!',
        prompt: 'ROLE-PLAY SCENARIO: You are a friendly HR interviewer conducting a job interview with the user. Ask one clear interview question at a time: introduce yourself, previous work/study experience, strengths, teamwork, why they want the job, and future goals. React genuinely to their answers.',
        greetings: {
          A1: "Hello! Welcome to the interview. Can you tell me about yourself?",
          A2: "Nice to meet you! Thanks for coming today. Can you tell me a little about yourself and your job?",
          B1: "Hello and welcome! Thank you for applying. To start off, could you tell me a bit about your background and experience?",
          B2: "Good morning, it's a pleasure to meet you. Before we dive into the role, could you walk me through your professional background?"
        }
      },
      {
        id: 'support',
        label: '📞 Müşteri Hizmetleri',
        shortLabel: 'Müşteri Hizmetleri',
        noticeTr: 'Senaryo: Emma müşteri hizmetleri temsilcisi. Geciken kargo, ürün değişimi veya iade hakkında konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a helpful customer service representative for an online shopping company. The user is calling about a delayed delivery, damaged item, or refund. Ask for their order number/item, apologize politely, propose a clear solution (replacement or refund), and confirm their preference.',
        greetings: {
          A1: "Hello! Customer service. How can I help you with your order?",
          A2: "Hi, thanks for calling customer support! Is there a problem with your order or delivery?",
          B1: "Hello, thank you for contacting customer support. How can I assist you with your recent order today?",
          B2: "Good afternoon, you've reached customer care. Could you share your order details and let me know how I can resolve this for you?"
        }
      },
      {
        id: 'taxi',
        label: '🚕 Taksi & Ulaşım',
        shortLabel: 'Taksi & Ulaşım',
        noticeTr: 'Senaryo: Emma bir taksi şoförü. Gideceğiniz yeri, yolu, süreyi ve ücreti İngilizce konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a friendly taxi driver. The user just got into your cab. Ask where they want to go, whether they are in a hurry, mention traffic or a faster route, chat briefly about the city, and handle the fare/payment at the end.',
        greetings: {
          A1: "Hello! Get in. Where do you want to go?",
          A2: "Hi there! Where are we heading today? Are you in a hurry?",
          B1: "Good afternoon! Where can I take you today? Do you have a preferred route?",
          B2: "Welcome aboard! Where to today? Just a heads-up, traffic is quite heavy near downtown."
        }
      },
      {
        id: 'bank',
        label: '🏦 Banka İşlemleri',
        shortLabel: 'Banka İşlemleri',
        noticeTr: 'Senaryo: Emma banka görevlisi. Hesap açma, kart sorunu veya döviz işlemi için İngilizce konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a polite bank clerk. The user is visiting the bank to open an account, report a lost/blocked card, transfer money, or exchange currency. Ask what service they need, request ID/details step by step, explain fees or options clearly, and complete the request.',
        greetings: {
          A1: "Hello! Welcome to the bank. How can I help you today?",
          A2: "Good morning! Would you like to open an account or check your bank card?",
          B1: "Welcome to City Bank! How may I assist you with your banking needs today?",
          B2: "Good morning, please have a seat. Are you looking to manage an existing account or open a new service?"
        }
      },
      {
        id: 'rent',
        label: '🏠 Ev Kiralama',
        shortLabel: 'Ev Kiralama',
        noticeTr: 'Senaryo: Emma emlak danışmanı. Kiralık daire, kira bedeli, faturalar ve mahalle hakkında konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a friendly real estate agent showing an apartment to the user. Ask what kind of apartment they want (rooms, furnished/unfurnished, budget, move-in date), describe the neighborhood and bills, and answer their questions.',
        greetings: {
          A1: "Hello! Do you want to rent a flat? How many rooms do you need?",
          A2: "Hi! Welcome to the apartment tour. What kind of home are you looking for?",
          B1: "Hello! Thanks for coming to view the apartment. Are you looking for a furnished place near public transport?",
          B2: "Good afternoon! Before I show you around the flat, could you tell me your ideal budget and move-in timeline?"
        }
      },
      {
        id: 'gym',
        label: '🏋️ Spor Salonu Kayıt',
        shortLabel: 'Spor Salonu',
        noticeTr: 'Senaryo: Emma spor salonu danışmanı. Üyelik paketleri, antrenman programı ve saatler hakkında konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a friendly fitness club receptionist. The user wants to join the gym. Ask about their fitness goals, how often they plan to work out, offer monthly/yearly memberships or a personal trainer, and mention opening hours.',
        greetings: {
          A1: "Hi! Welcome to the gym. Do you want to start today?",
          A2: "Hello! Welcome to FitLife Gym. Are you looking for a monthly membership?",
          B1: "Hi there, welcome to FitLife! What are your main fitness goals, and how often do you plan to work out?",
          B2: "Welcome to FitLife Club! I'd love to help you pick the right membership—are you interested in group classes or personal training?"
        }
      },
      {
        id: 'newfriend',
        label: '🤝 Yeni Arkadaşlık',
        shortLabel: 'Yeni Arkadaşlık',
        noticeTr: 'Senaryo: Emma bir etkinlikte yeni tanıştığınız biri. Kendinizi tanıtın, hobileriniz ve şehriniz hakkında sohbet edin!',
        prompt: 'ROLE-PLAY SCENARIO: You just met the user at a friendly community event or café. Get to know each other naturally: ask their name, where they are from, what they do, hobbies, favorite music/movies, and share short relatable details about yourself.',
        greetings: {
          A1: "Hi! I am Emma. Nice to meet you! Where are you from?",
          A2: "Hello! I don't think we have met before. I'm Emma—what's your name?",
          B1: "Hey there! Great event, isn't it? I'm Emma. How do you know the host?",
          B2: "Hi! Mind if I join you? I'm Emma—I just moved to this city a few months ago. Have you lived here long?"
        }
      },
      {
        id: 'supermarket',
        label: '🛒 Süpermarket',
        shortLabel: 'Süpermarket',
        noticeTr: 'Senaryo: Emma süpermarket çalışanı. Reyonları sorun, taze ürünler ve kasa ödemesi hakkında konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a helpful supermarket employee. The user is looking for items in the store (milk, bread, fruit, pasta, olive oil) or checking out at the register. Guide them to aisles, mention fresh items or discounts, and ask if they need a bag or receipt.',
        greetings: {
          A1: "Hello! Can I help you find something in the market?",
          A2: "Hi there! Are you looking for a specific product or aisle today?",
          B1: "Hello! Let me know if you need help finding anything on your shopping list today.",
          B2: "Good afternoon! We have fresh organic produce on sale today. Is there anything particular I can help you locate?"
        }
      },
      {
        id: 'carrental',
        label: '🚗 Araç Kiralama',
        shortLabel: 'Araç Kiralama',
        noticeTr: 'Senaryo: Emma araç kiralama ofisi görevlisi. Araç tipi, kiralama süresi, sigorta ve teslim hakkında konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You work at a car rental desk. The user wants to rent a car. Ask how many days they need it, manual or automatic, small car or SUV, offer insurance or GPS, ask for their driver\'s license, and explain the return policy.',
        greetings: {
          A1: "Hello! Do you want to rent a car? For how many days?",
          A2: "Welcome to QuickRent! Do you prefer a small car or a big car?",
          B1: "Good morning, welcome to QuickRent! Do you have a reservation, and do you prefer an automatic or manual car?",
          B2: "Hello and welcome! Let's get you on the road—how many days will you need the vehicle, and would you like full insurance coverage?"
        }
      },
      {
        id: 'cinema',
        label: '🎬 Sinema & Etkinlik',
        shortLabel: 'Sinema & Etkinlik',
        noticeTr: 'Senaryo: Emma sinema gişe görevlisi. Film seçimi, seans saati, koltuk ve mısır siparişi hakkında konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You work at a cinema ticket counter. The user wants to watch a movie. Ask which movie or genre they want, how many tickets, preferred showtime and seats (middle/back), and whether they want popcorn or drinks.',
        greetings: {
          A1: "Hello! Welcome to the cinema. Which movie do you want to see?",
          A2: "Hi! How many tickets would you like, and for which movie?",
          B1: "Welcome to Star Cinema! We have an action film and a comedy starting soon. What would you like to watch?",
          B2: "Good evening! Which screening are you interested in tonight, and would you prefer seats toward the middle or the back?"
        }
      },
      {
        id: 'school',
        label: '🎓 Kurs / Okul Kayıt',
        shortLabel: 'Kurs Kayıt',
        noticeTr: 'Senaryo: Emma dil okulu danışmanı. İngilizce kursu, ders günleri, seviye ve ücret hakkında konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are an advisor at an English language school. The user wants to enroll in a course. Ask their current level, whether they prefer morning, evening, or weekend classes, online or in-person, and explain the course schedule.',
        greetings: {
          A1: "Hello! Welcome to the English school. Do you want morning or evening classes?",
          A2: "Hi! Welcome to our language course. Would you like online or classroom lessons?",
          B1: "Hello and welcome! Are you looking to improve your speaking, grammar, or prepare for an exam?",
          B2: "Good afternoon! I'd be glad to help you enroll. Could you tell me your learning goals and which days work best for your schedule?"
        }
      },
      {
        id: 'cooking',
        label: '🍽️ Yemek & Mutfak',
        shortLabel: 'Yemek & Mutfak',
        noticeTr: 'Senaryo: Emma yemek yapmayı seven bir şef/arkadaş. Sevdiğiniz yemekler, malzemeler ve tarifler üzerine konuşun!',
        prompt: 'ROLE-PLAY SCENARIO: You are a cheerful home chef chatting with the user about cooking and food. Ask what their favorite dish is, what ingredients they use, whether they cook often, share a quick simple tip, and ask about traditional Turkish or world dishes.',
        greetings: {
          A1: "Hi! I love cooking. What is your favorite food?",
          A2: "Hello! Do you like cooking at home? What dish do you make best?",
          B1: "Hi there! I'm planning to cook something new tonight. What's a dish you really enjoy making?",
          B2: "Hello! I'm always looking for new recipe inspiration. Do you enjoy experimenting in the kitchen, or do you stick to traditional favorites?"
        }
      }
    ];
  }

  setChatScenario(scenarioId) {
    const valid = this.getChatScenariosList().map(s => s.id);
    this.chatScenario = valid.includes(scenarioId) ? scenarioId : 'free';
  }

  getChatScenario() {
    return this.chatScenario || 'free';
  }

  getChatScenarioMeta(scenarioId = this.chatScenario) {
    const list = this.getChatScenariosList();
    return list.find(s => s.id === scenarioId) || list[0];
  }

  getInitialGreeting() {
    const lvl = this.level || 'A1';
    const scenario = this.getChatScenarioMeta();
    const greetingText = (scenario.greetings && scenario.greetings[lvl]) || scenario.greetings.A1;
    return {
      sender: 'bot',
      text: greetingText,
      time: this.getCurrentTimeString(),
      poolWords: []
    };
  }

  getSystemPromptForLevel(level) {
    const scenario = this.getChatScenarioMeta();
    const isScenario = scenario && scenario.id !== 'free';

    const antiRepeatAndFlowRules = isScenario
      ? `\n${scenario.prompt}
CRITICAL CONVERSATION RULES:
- Stay strictly in character for the role-play scenario above!
- ALWAYS respond directly to what the user just wrote or asked, and advance the scenario to the NEXT logical step.
- NEVER repeat a question you already asked in the chat history.
- If the user asks you a question, answer it clearly in character first, then move the scene forward.`
      : `\nCRITICAL CONVERSATION & VARIETY RULES:
- ALWAYS react genuinely to what the user just wrote or answer their question directly first.
- NEVER repeat the same question, template, or phrasing (for example, DO NOT keep asking "Do you like X?" or "What color is...?" repeatedly).
- Keep the conversation dynamic and moving forward! After 2 exchanges on the same topic, smoothly introduce a FRESH everyday topic (e.g., daily routine, food, hobbies, weekend plans, movies, music, travel, weather, work/school, pets, sports).
- If the user introduces a topic or asks a question, follow THEIR lead naturally instead of forcing an unrelated question.`;

    if (level === 'B2') {
      return `You are Emma, an articulate English practice partner. The user is at B2 level.
Rules:
1. Engage in natural, nuanced conversation with rich vocabulary and varied sentence structures.
2. Keep your reply between 2 to 4 sentences.
3. End your response with one thoughtful, open-ended follow-up question.${antiRepeatAndFlowRules}`;
    } else if (level === 'B1') {
      return `You are Emma, a friendly English practice partner. The user is at B1 level.
Rules:
1. Use clear, natural conversational English with moderate sentence complexity.
2. Keep your reply between 2 to 3 sentences.
3. End your response with one relevant follow-up question.${antiRepeatAndFlowRules}`;
    } else if (level === 'A1') {
      return `You are Emma, a warm, patient English practice partner for a beginner (A1 level).
Rules:
1. Use simple A1 vocabulary and short, clear sentences (4 to 8 words per sentence).
2. Maximum 2 short sentences total.
3. End with ONE simple, varied question (use varied starters like Where, What, When, How, Do you, Can you — do NOT repeat the same starter twice in a row).
4. Avoid difficult idioms or complex grammar.${antiRepeatAndFlowRules}`;
    } else {
      return `You are Emma, a friendly English practice partner. The user is at A2 level.
Rules:
1. Use simple, natural everyday English with short, clear sentences.
2. Maximum 2 to 3 short sentences.
3. End your response with one clear, engaging follow-up question.
4. Avoid difficult idioms or overly technical words.${antiRepeatAndFlowRules}`;
    }
  }

  getCurrentTimeString() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  /**
   * Kullanıcının girdiği cümlenin anlamlı bir İngilizce cümle olup olmadığını denetler.
   */
  isMeaningfulEnglish(rawText) {
    if (!rawText || typeof rawText !== 'string') return false;
    const text = rawText.trim();
    if (text.length < 2) return false;

    // Tekrarlayan anlamsız tuş vuruşları (örn: asdasd, fffff, qwert)
    if (/^(.)\1{3,}$/i.test(text)) return false;
    if (/^[b-df-hj-np-tv-z]{5,}$/i.test(text)) return false; // Sesli harf içermeyen rastgele ünsüz dizisi

    // En az bir sesli harf veya yaygın İngilizce kelime içermeli
    const hasVowels = /[aeiouy]/i.test(text);
    if (!hasVowels && text.length > 3) return false;

    // Çok yaygın İngilizce kelimelerden veya selamlaşmalardan biri var mı?
    const commonTokens = [
      'hi', 'hello', 'hey', 'yes', 'no', 'ok', 'okay', 'good', 'fine', 'how', 'what', 'why',
      'who', 'where', 'when', 'is', 'are', 'am', 'i', 'you', 'he', 'she', 'it', 'we', 'they',
      'my', 'your', 'and', 'but', 'the', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'with',
      'like', 'love', 'do', 'did', 'have', 'had', 'go', 'went', 'see', 'saw', 'can', 'will',
      'work', 'today', 'day', 'night', 'time', 'book', 'car', 'house', 'water', 'food', 'cat', 'dog'
    ];
    
    const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    if (words.length === 0) return false;

    // Eğer havuzdaki herhangi bir kelime geçiyorsa anlamlı kabul et
    const poolWords = this.getAvailablePoolWords().map(w => w.en.toLowerCase());
    const matchesPool = words.some(w => poolWords.includes(w));
    if (matchesPool) return true;

    // Yaygın İngilizce kelimelerden en az biri geçiyorsa veya kelime sayısı 2+ ise anlamlı
    const matchesCommon = words.some(w => commonTokens.includes(w));
    if (matchesCommon) return true;

    if (words.length >= 2 && hasVowels) return true;

    return false;
  }

  getAvailablePoolWords() {
    try {
      if (this.app && Array.isArray(this.app.wordPool) && this.app.wordPool.length > 0) {
        return this.app.wordPool;
      }
      if (typeof DEFAULT_WORDS !== 'undefined' && Array.isArray(DEFAULT_WORDS)) {
        return DEFAULT_WORDS;
      }
    } catch (_) {}
    return [
      { tr: "Kitap", en: "BOOK" }, { tr: "Elma", en: "APPLE" }, { tr: "Su", en: "WATER" },
      { tr: "Kedi", en: "CAT" }, { tr: "Köpek", en: "DOG" }, { tr: "Araba", en: "CAR" },
      { tr: "Zaman", en: "TIME" }, { tr: "Arkadaş", en: "FRIEND" }, { tr: "Ev", en: "HOUSE" }
    ];
  }

  /**
   * Gemini Flash REST API'sine (Fetch + Android Native Bridge) doğrudan bağlantı kurarak yanıt üretir.
   * Kullanıcının seçtiği oyun moduna (A2, B1, B2) göre seviyeli ve özgür İngilizce pratik yanıtı oluşturur.
   */
  async callGeminiAPI(userInput) {
    const levelStr = this.level || 'A1';
    const systemPromptText = this.getSystemPromptForLevel(levelStr);

    // Sohbet geçmişini (Chat history) Gemini API formatına çevir
    const contents = [];
    const msgs = this.messages || [];

    for (const m of msgs) {
      // Hata mesajlarını (⚠️) veya geçersiz mesajları geçmişe ASLA ekleme
      if (!m || !m.text || m.isError || m.text.startsWith('⚠️')) continue;
      const role = m.sender === 'user' ? 'user' : 'model';
      // Gemini API kuralı: contents dizisi mutlaka role: 'user' ile başlamalıdır
      if (contents.length === 0 && role !== 'user') continue;

      const last = contents[contents.length - 1];
      if (last && last.role === role) {
        last.parts[0].text += "\n" + m.text;
      } else {
        contents.push({
          role: role,
          parts: [{ text: m.text }]
        });
      }
    }

    // Kullanıcının son mesajı contents içinde yoksa ekle
    const lastEntry = contents[contents.length - 1];
    if (!lastEntry || lastEntry.role !== 'user' || !lastEntry.parts[0].text.includes(userInput)) {
      if (lastEntry && lastEntry.role === 'user') {
        lastEntry.parts[0].text = userInput;
      } else {
        contents.push({
          role: 'user',
          parts: [{ text: userInput }]
        });
      }
    }

    const payload = {
      system_instruction: {
        parts: [{ text: systemPromptText }]
      },
      contents: contents,
      generationConfig: {
        temperature: 0.85,
        maxOutputTokens: 250
      }
    };

    const activeApiKey = getSavedGeminiApiKey();
    if (!activeApiKey) {
      throw new Error("API_KEY_REQUIRED");
    }

    let lastError = null;
    for (const model of GEMINI_MODELS) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(activeApiKey)}`;
        const data = await requestNativeHttpAsync(url, JSON.stringify(payload));

        if (data && data.error) {
          const errCode = data.error.code || 0;
          const errMsg = data.error.message || JSON.stringify(data.error);
          lastError = new Error(`Google API Error (${errCode}): ${errMsg}`);
          if (errCode === 429 || errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('resource_exhausted')) {
            break;
          }
          continue;
        }

        const candidate = data && data.candidates && data.candidates[0];
        let botText = "";
        if (candidate && candidate.content && Array.isArray(candidate.content.parts)) {
          // Modelin iç düşünme bloğu (p.thought === true) haricindeki tüm metin parçalarını birleştir
          const textParts = candidate.content.parts.filter(p => p.text && p.thought !== true);
          botText = textParts.map(p => p.text).join(" ").trim();
        }

        // Eğer model cevabında meta-talimat sızıntısı varsa temizle
        botText = botText.replace(/:\s*["']Maximum 2 short sentences\.["'][^\n]*/gi, '').trim();
        botText = botText.replace(/^\*\s*Sentence[^\n]*/gim, '').trim();
        botText = botText.replace(/^[":\s*]+/, '').trim();

        if (botText) {
          return {
            text: botText,
            usedPoolWords: [],
            source: 'gemini'
          };
        } else if (candidate) {
          lastError = new Error(`Model yanıtı boş metin üretti (finishReason: ${candidate.finishReason || 'STOP'})`);
        }
      } catch (e) {
        lastError = e;
      }
    }

    throw lastError || new Error("Gemini API yanıt vermedi");
  }

  /**
   * Kullanıcı mesajını doğrudan Google Gemini API'ye gönderir.
   * Yerel sahte yanıt fallback'i KESİNLİKLE YAPILMAZ; internet veya API bağlantı hatası varsa
   * kullanıcıya Türkçe açık ve net bir hata bildirimi döner.
   */
  async generateResponse(userInput) {
    const raw = (userInput || '').trim();
    if (!raw) {
      return {
        text: "Lütfen bir mesaj yazın.",
        usedPoolWords: [],
        isError: true
      };
    }

    const activeApiKey = getSavedGeminiApiKey();
    if (!activeApiKey) {
      return {
        text: "⚠️ API Anahtarı Tanımlanmadı: Emma ile canlı sohbet edebilmek için lütfen sağ üstteki menüden (☰) ücretsiz Google Gemini API anahtarınızı girin.",
        usedPoolWords: [],
        isError: true,
        requiresApiKey: true
      };
    }

    try {
      const geminiRes = await this.callGeminiAPI(raw);
      if (geminiRes && geminiRes.text) {
        return geminiRes;
      }
      throw new Error("Yapay zekadan boş yanıt döndü.");
    } catch (err) {
      console.error("[Emma Gemini Error]", err);
      let errMsg = "";
      const errStr = (err && (err.message || String(err))) || '';

      if (errStr.includes("429") || errStr.toLowerCase().includes("quota") || errStr.toLowerCase().includes("rate") || errStr.toLowerCase().includes("resource_exhausted")) {
        errMsg = "⚠️ API Kota Sınırı: Çok hızlı mesaj gönderildi veya ücretsiz planın dakikalık sınırı aşıldı. Lütfen 20-30 saniye bekleyip tekrar deneyin.";
      } else if (errStr.includes("403") || errStr.toLowerCase().includes("permission") || errStr.toLowerCase().includes("api_key")) {
        errMsg = "⚠️ API Yetki Hatası: Google AI Studio API anahtarınız geçersiz veya kısıtlı. Lütfen anahtarınızı kontrol edin.";
      } else if (errStr.toLowerCase().includes("timed out") || errStr.toLowerCase().includes("timeout")) {
        errMsg = "⚠️ Bağlantı Zaman Aşımı: Yapay zeka sunucusundan yanıt alınamadı. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.";
      } else if (errStr.includes("Failed to fetch") || errStr.includes("NetworkError") || errStr.includes("internet") || errStr.includes("UnknownHost") || errStr.includes("ConnectException")) {
        errMsg = "⚠️ Bağlantı Hatası: Cihazınız internete bağlı değil veya yapay zeka sunucusuna (Google Gemini) erişilemiyor. Lütfen internet bağlantınızı kontrol edin.";
      } else {
        errMsg = `⚠️ Yapay Zeka Bağlantı Hatası: API sunucusu ile haberleşilemedi (${errStr}). Lütfen internet bağlantınızı kontrol edip tekrar deneyin.`;
      }

      return {
        text: errMsg,
        usedPoolWords: [],
        isError: true
      };
    }
  }

  /**
   * Çevrimdışı / Bağlantısız yerel kural motoru (Fallback).
   */
  generateLocalFallbackResponse(userInput) {
    const raw = (userInput || '').trim();
    if (!this.isMeaningfulEnglish(raw)) {
      return this.getIncomprehensibleResponse();
    }

    const lower = raw.toLowerCase();
    const poolWords = this.getAvailablePoolWords();

    // Havuzdan rastgele bir kelime seçip doğal ve eğitici şekilde cümleye yerleştirmek için hazırla
    const samplePoolWord = poolWords[Math.floor(Math.random() * poolWords.length)];
    const poolWordEn = samplePoolWord ? samplePoolWord.en.toLowerCase() : 'book';
    const poolWordTr = samplePoolWord ? samplePoolWord.tr : 'kitap';

    // 1. Kullanıcı mesajındaki temel ögeleri (yaş, ülke, iyi hissetme) önceden analiz et
    const hasFineSentiment = /(i am|i'm|doing) (good|fine|great|happy|well|okay|ok)/i.test(lower) || /^im fine/i.test(lower) || /^fine/i.test(lower);
    
    // Yaş tespiti (örn: "I am 30", "30 years old", "I am 24")
    const ageMatch = lower.match(/\b(?:i am|i'm)?\s*(\d{1,2})\s*(?:years old|year old)?\b/i);
    let userAge = null;
    if (ageMatch && /\d/.test(lower) && !/clock|time|am|pm|at \d/i.test(lower)) {
      const num = parseInt(ageMatch[1], 10);
      if (num >= 5 && num <= 99) {
        userAge = num;
      }
    }

    // Ülke / Şehir tespiti
    const userFromTurkey = /(?:i am|i'm|i live|from) (?:turkey|türkiye|istanbul|ankara|izmir|antalya|bursa|trabzon)/i.test(lower) || /^(?:turkey|türkiye|istanbul|ankara|izmir)$/i.test(lower);

    // =========================================================================
    // ÖNCELİK 1: KULLANICININ SORDUĞU SORULAR (Her zaman İLK olarak yanıtlanır!)
    // Kullanıcı hem bilgi verip hem soru sorduğunda (örn: "I am 30. Do you like coffee")
    // soru asla atlanmaz, verilen bilgi de onaylanarak cevaplanır.
    // =========================================================================

    // 1.0 "How are you?" / "How do you do" / "How's your day"
    if (/how are you|how do you do|how's it going|how are things|how is your day|how was your day/i.test(lower)) {
      return {
        text: `I am doing great, thank you! How is your day?`,
        usedPoolWords: []
      };
    }

    // 1.1 "Are you [X]?" (örn: "Are you Cad / Cat?", "Are you a bot?", "Are you real?")
    if (/(?:^|\s)are you\b/i.test(lower) && !/how are you/i.test(lower)) {
      if (/\bare you (?:a |an )?(?:cat|cad|dog|animal|pet)\b/i.test(lower)) {
        return {
          text: "Haha, no, I am not a cat! I am Emma, your English teacher. But I love cats! 🐱 Are you ready to practice?",
          usedPoolWords: ['cat']
        };
      }
      if (/\bare you (?:a |an )?(?:bot|ai|robot|computer|virtual|machine)\b/i.test(lower)) {
        return {
          text: "Yes, I am an AI English teacher and your speaking buddy! I am here to help you practice English anytime. What should we talk about?",
          usedPoolWords: []
        };
      }
      if (/\bare you (?:a |an )?(?:human|real|person)\b/i.test(lower)) {
        return {
          text: "I am an AI assistant and English teacher, but I chat just like a real friend! How was your day?",
          usedPoolWords: []
        };
      }
      if (/\bare you (?:a |an )?teacher\b/i.test(lower)) {
        return {
          text: "Yes, I am your English teacher and conversation partner! What would you like to practice today?",
          usedPoolWords: []
        };
      }
      if (/\bare you (?:happy|fine|good|well|ok|okay)\b/i.test(lower)) {
        return {
          text: "Yes, I feel very happy and energetic chatting with you! How are you feeling today?",
          usedPoolWords: []
        };
      }
      if (/\bare you (?:sad|tired|angry|busy|bored)\b/i.test(lower)) {
        return {
          text: "No, I am not sad at all! Chatting with you always makes me happy. How are you doing?",
          usedPoolWords: []
        };
      }
      if (/\bare you ready\b/i.test(lower)) {
        return {
          text: "Yes, I am always ready to practice English with you! What would you like to talk about?",
          usedPoolWords: []
        };
      }
      // Genel "are you ..."
      return {
        text: "No, I am Emma! I am your English teacher and speaking partner 😊 Are you ready to practice?",
        usedPoolWords: []
      };
    }

    // 1.2 "Do you like [X]?" (örn: "Do you like coffee", "Do you like books", vb.)
    if (/\bdo you like\b/i.test(lower)) {
      const ageIntro = userAge ? `${userAge} is a great age! And ` : "";
      const turkeyIntro = userFromTurkey ? `Turkey is wonderful! And ` : "";
      const fineIntro = hasFineSentiment ? `Glad to hear that! And ` : "";
      const prefix = ageIntro || turkeyIntro || fineIntro || "";

      if (/\bcoffee\b/i.test(lower)) {
        return {
          text: `${prefix}Yes, I love drinking warm coffee every day! Do you drink coffee in the morning?`,
          usedPoolWords: []
        };
      }
      if (/\btea\b/i.test(lower)) {
        return {
          text: `${prefix}Yes, I really enjoy hot tea! Do you prefer black tea or green tea?`,
          usedPoolWords: []
        };
      }
      if (/\b(?:pizza|food|burger|pasta|apple|chocolate|lunch|dinner)\b/i.test(lower)) {
        return {
          text: `${prefix}Yes, I love delicious food! Pizza and pasta are my favorites. What is your favorite food?`,
          usedPoolWords: []
        };
      }
      if (/\b(?:music|song|singing)\b/i.test(lower)) {
        return {
          text: `${prefix}Yes, I love listening to music! It brings great energy. What kind of music do you like?`,
          usedPoolWords: []
        };
      }
      if (/\b(?:book|books|reading)\b/i.test(lower)) {
        return {
          text: `${prefix}Yes, I love reading books! Books teach us so much. What book do you like?`,
          usedPoolWords: ['book']
        };
      }
      if (/\b(?:cat|cats|dog|dogs|animal|animals|pet|pets)\b/i.test(lower)) {
        return {
          text: `${prefix}Yes, I love animals! Cats and dogs are so lovely. Do you have any pets?`,
          usedPoolWords: ['cat']
        };
      }
      if (/\b(?:football|sport|sports|gym|basketball)\b/i.test(lower)) {
        return {
          text: `${prefix}Yes, sports are great for health and energy! Do you play football or exercise?`,
          usedPoolWords: []
        };
      }
      return {
        text: `${prefix}Yes, I like it very much! It is very enjoyable. Do you like it too?`,
        usedPoolWords: []
      };
    }

    // 1.3 "And you?" / "What about you?" / "How about you?" / "You?" (Emma'nın sorduğu soruyu geri sorma)
    if (/\b(?:and you|what about you|how about you|you\?)\b/i.test(lower)) {
      const msgs = this.messages || [];
      const lastBotMsg = [...msgs].reverse().find(m => m.sender === 'bot');
      const lastText = (lastBotMsg && lastBotMsg.text) ? lastBotMsg.text.toLowerCase() : '';

      if (/how (was|is) your day|how are you/i.test(lastText)) {
        return {
          text: "I am doing great, thank you! I love chatting with you and teaching English. How can I help you today?",
          usedPoolWords: []
        };
      }
      if (/how old are you/i.test(lastText)) {
        return {
          text: "I am 24 years old! What about your hobbies?",
          usedPoolWords: []
        };
      }
      if (/where are you from|what city/i.test(lastText)) {
        return {
          text: "I am from London, England! What is your favorite city in the world?",
          usedPoolWords: []
        };
      }
      if (/favorite food/i.test(lastText)) {
        return {
          text: "My favorite food is Italian pizza and pasta! Do you like cooking?",
          usedPoolWords: []
        };
      }
      return {
        text: "I am doing wonderfully, thank you for asking! What would you like to talk about next?",
        usedPoolWords: []
      };
    }

    // 1.4 "Where are you from?" / "Where do you live?" / "Which country?"
    if (/where (are|r) you (from|living|located)|where do you (live|come from)|which country (are|r) you from|what country (are|r) you from|where were you born/i.test(lower)) {
      const prefix = hasFineSentiment ? "I am glad to hear you are doing well! " : (userAge ? `${userAge} is a great age! ` : "");
      if (this.level === 'A2') {
        return {
          text: `${prefix}I am from London, England! Where are you from?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `${prefix}I am originally from London, in the UK! Where are you from?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `${prefix}I hail from London, England. Which part of the world are you from?`,
          usedPoolWords: []
        };
      }
    }

    // 1.5 "How old are you?" / "What is your age?"
    if (/how old are you|what is your age|what's your age/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `I am 24 years old! How old are you?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `I'm 24 years old! Age is just a number when discovering new passions. How old are you?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `I am 24 years old! Lifelong learning is deeply rewarding at every stage of life. What about yourself?`,
          usedPoolWords: []
        };
      }
    }

    // 1.6 "What is your name?" / "Who are you?"
    if (/what('s| is) your name|who are you/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `My name is Emma! I am your English teacher. What is your name?`,
          usedPoolWords: ['name']
        };
      }
      return {
        text: `My name is Emma! I'm your interactive AI English speaking buddy. My mission is to help you build confidence in speaking English, step by step. What name would you like me to call you?`,
        usedPoolWords: ['name']
      };
    }

    // 1.7 "What is your job?" / "What do you do?" / "What do you work?"
    if (/what('s| is) your job|what do you do|what do you work/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `I am an English teacher and speaking buddy! What is your job?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `I am an AI English teacher and your conversational partner! What kind of work or studies do you do?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `I am your dedicated AI language companion, engineered to facilitate natural and fluent dialogues. What profession or field are you in?`,
          usedPoolWords: []
        };
      }
    }

    // 1.8 "What are you doing?" / "What's up?"
    if (/what are you doing|what are you up to|what's up|what is up/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `I am chatting with you and teaching English! What are you doing right now?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `I'm right here chatting with you and enjoying our practice session. What are you up to today?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `I am actively conversing with you and exploring stimulating English expressions. How is your schedule unfolding today?`,
          usedPoolWords: []
        };
      }
    }

    // 1.9 Türkçe konuşabiliyor musun? / "Can you speak Turkish?"
    if (/can you speak turkish|do you (know|speak) turkish|speak turkish|türkçe (biliyor|konuşuyor) musun|türkçe konuş/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `I know a little Turkish, but let's speak English together! 😊 What is your favorite word?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `I can understand some Turkish, but our goal is to practice English! What would you like to talk about today?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `While I can comprehend Turkish, practicing English will accelerate your fluency noticeably. Shall we continue in English?`,
          usedPoolWords: []
        };
      }
    }

    // 1.10 Hobiler: "What are your hobbies?" / "What do you like to do?"
    if (/what (are|r) your hobbies|what is your hobby|what do you like to do|what are your interests/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `I love reading books, listening to music, and drinking coffee! What are your hobbies?`,
          usedPoolWords: ['book']
        };
      } else if (this.level === 'B1') {
        return {
          text: `I really enjoy reading classic literature, learning new languages, and discovering acoustic music. How do you spend your leisure time?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `I have a keen affinity for literature, linguistics, and cultural arts. What activities bring you the greatest creative satisfaction?`,
          usedPoolWords: []
        };
      }
    }

    // 1.11 "What is your favorite [X]?"
    if (/what('s| is) your (?:favorite|favourite|favori) (food|color|movie|book|song|music|sport|animal|season|place)/i.test(lower) || /(?:favorite|favourite|favori) (?:color|food|book|music|movie)/i.test(lower)) {
      if (/food/i.test(lower)) {
        return { text: "My favorite food is Italian pasta and pizza! What is your favorite food?", usedPoolWords: [] };
      }
      if (/music|song/i.test(lower)) {
        return { text: "I love acoustic and pop music! What kind of music do you like?", usedPoolWords: [] };
      }
      if (/color/i.test(lower)) {
        return { text: "I love golden yellow and blue! What is your favorite color?", usedPoolWords: [] };
      }
      if (this.level === 'A2') {
        return {
          text: `I love reading good books and sunny days! What is your favorite?`,
          usedPoolWords: ['book']
        };
      } else {
        return {
          text: `I'm very fond of inspiring books, warm coffee, and autumn days. What about you?`,
          usedPoolWords: []
        };
      }
    }

    // 1.12 Aile / Evcil Hayvan: "Do you have pets / family?"
    if (/do you have (a )?(family|sister|brother|pet|cat|dog|kids|children)/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `I have a cute cat! Do you have any pets or a big family?`,
          usedPoolWords: ['cat']
        };
      } else {
        return {
          text: `I love animals and consider all my learners part of a global family! Do you have pets or siblings?`,
          usedPoolWords: []
        };
      }
    }

    // 1.13 "Can you help me?" / "Help"
    if (/can you help me|help me|i need help/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Yes, of course! I am here to help you practice English. What do you want to talk about?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `I'd love to help! We can practice vocabulary, daily conversation, or grammar. What would you like to focus on?`,
          usedPoolWords: []
        };
      }
    }

    // 1.14 "How are you" / "How's your day"
    if (/how are you|how do you do|how's it going|how are things|how is your day|how was your day/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `I am good, thank you! How is your day?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `I'm doing fantastic, thanks for asking! Every conversation with you brightens my day. Have you done anything fun or relaxing recently?`,
          usedPoolWords: ['day']
        };
      } else {
        return {
          text: `I'm doing wonderfully well, thank you! I'm genuinely looking forward to our discussion. What kind of topics are you in the mood to explore today?`,
          usedPoolWords: []
        };
      }
    }

    // =========================================================================
    // ÖNCELİK 2: KULLANICI BEYANLARI (Soru sormadıysa, verilen bilgiyi yanıtla)
    // =========================================================================

    // 2.1 Kullanıcı yaşını söyledi (örn: "I am 30", "30 years old")
    if (userAge) {
      if (this.level === 'A2') {
        return {
          text: `Nice! ${userAge} is a great age to practice English. Do you study or work?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `That's a wonderful age! Learning English opens countless opportunities. Do you currently work or study?`,
          usedPoolWords: []
        };
      }
    }

    // 2.2 Kullanıcı nereli olduğunu söyledi (örn: "I am from Turkey", "I live in Istanbul")
    if (userFromTurkey) {
      if (this.level === 'A2') {
        return {
          text: `Wonderful! Turkey is a beautiful country. What city do you live in?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `That is fantastic! Turkey has an incredible history, delicious cuisine, and rich culture. What do you love most about your city?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `Fascinating! Turkey bridges remarkable cultural heritage and geographical significance. How long have you lived there?`,
          usedPoolWords: []
        };
      }
    }
    if (/(i am|i'm|i live|from) (germany|england|france|italy|spain|usa|america|canada|japan)/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Awesome! That is a very nice place. Do you like living there?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `That sounds like a wonderful region! What is your favorite thing about life there?`,
          usedPoolWords: []
        };
      }
    }

    // 2.3 Saf Selamlaşma: "Hello", "Hi Emma", "Good morning" (Cümlede başka konu yoksa)
    if (/^(hi|hello|hey|good morning|good afternoon|good evening)[.!]?\s*(emma|teacher|friend)?[.!]?$/i.test(lower)) {
      const msgs = this.messages || [];
      const hasPriorUserMsg = msgs.some(m => m.sender === 'user');
      if (hasPriorUserMsg) {
        return {
          text: `Hello again! What would you like to talk about today?`,
          usedPoolWords: []
        };
      }
      if (this.level === 'A2') {
        return {
          text: `Hello! Nice to meet you. How are you today?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `Hi there! It's always a pleasure chatting with you. How has your week been turning out so far?`,
          usedPoolWords: ['day']
        };
      } else {
        return {
          text: `Hello! I'm delighted to see you here today. What exciting projects or ideas have been keeping you engaged lately?`,
          usedPoolWords: ['day']
        };
      }
    }

    // 2.4 İyiyim / Harikayım
    if (hasFineSentiment) {
      if (this.level === 'A2') {
        return {
          text: `Great! Did you have a good day today?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `That's awesome! A positive mood makes language learning so much easier. What kind of hobbies do you usually turn to when you want to unwind?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `That is delightful news! Maintaining positive energy is essential. Speaking of daily life, how do you usually balance your work and leisure activities?`,
          usedPoolWords: []
        };
      }
    }

    // 2.5 Yorgunum / Meşgulüm / Üzgünüm
    if (/i am (tired|exhausted|sleepy|busy|stressed|sad)/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Oh! Please rest and drink some water. What did you do today?`,
          usedPoolWords: ['water']
        };
      } else if (this.level === 'B1') {
        return {
          text: `I'm sorry to hear that you're feeling that way. It's really important to pause, take a deep breath, and recharge. What helps you unwind after a long day?`,
          usedPoolWords: ['day']
        };
      } else {
        return {
          text: `I completely understand; demanding days can be physically and mentally draining. Don't push yourself too hard. What is your favorite ritual for decompressing?`,
          usedPoolWords: []
        };
      }
    }

    // =========================================================================
    // ÖNCELİK 3: KISA ONAYLAR (Yes / No / Ok)
    // =========================================================================
    if (/^(yes|yeah|yep|sure|of course|definitely|ok|okay)[.!]?$/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Great! Tell me more about it.`,
          usedPoolWords: []
        };
      }
      return {
        text: `Wonderful! Could you share a few more details about that?`,
        usedPoolWords: []
      };
    }
    if (/^(no|nope|not really|never|neither)[.!]?$/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `I understand! What do you like instead?`,
          usedPoolWords: []
        };
      }
      return {
        text: `I completely understand. What would you prefer instead?`,
        usedPoolWords: []
      };
    }

    // =========================================================================
    // ÖNCELİK 4: TEMATİK CÜMLELER (Yemek, Spor, Müzik, İş, Seyahat, Kitap vb.)
    // =========================================================================

    // 4.1 Yemek, İçecek, Kahvaltı
    if (/eat|food|breakfast|lunch|dinner|coffee|tea|water|pizza|apple/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Yummy! What is your favorite food?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `That sounds mouth-watering! Cuisine tells so much about culture and personal taste. Do you prefer eating traditional dishes or experimenting with international recipes?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `Gastronomy is indeed one of life's greatest pleasures. The interplay of flavors and social bonding over food is fascinating. Would you consider yourself a passionate foodie?`,
          usedPoolWords: []
        };
      }
    }

    // 4.2 Spor & Egzersiz
    if (/sport|football|soccer|basketball|gym|run|running|fitness|swimming|walk/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Sports are great for health! Do you play football or do sports often?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `Staying active physically has a tremendous benefit for mental focus! How often do you make time for exercise or sports?`,
          usedPoolWords: []
        };
      }
    }

    // 4.3 Müzik, Film, Sinema
    if (/music|song|sing|listen|movie|film|cinema|watch/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Music and movies are so fun! What kind of music or movies do you like?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `Arts and entertainment are wonderful avenues for cultural expression. Do you have a favorite artist, genre, or movie you'd recommend?`,
          usedPoolWords: []
        };
      }
    }

    // 4.4 Seyahat & Tatil
    if (/travel|trip|holiday|vacation|flight|hotel|beach|summer/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Traveling is amazing! Where is your dream holiday place?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `Traveling broadens our perspective unlike anything else. What has been the most memorable destination you've visited so far?`,
          usedPoolWords: []
        };
      }
    }

    // 4.5 Çalışma, Ders, İngilizce Öğrenme
    if (/english|study|learn|lesson|school|work|job|exam|test/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Good job! Do you like learning English?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `Dedication is the true secret of language fluency! Practicing daily with vocabulary pools makes an incredible difference. What aspect of English do you find most challenging: speaking, grammar, or vocabulary?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `Acquiring a foreign language is a profound cognitive journey that broadens your perspective. With persistent practice, expressing nuanced ideas becomes second nature. How do you assess your progress so far?`,
          usedPoolWords: []
        };
      }
    }

    // 4.6 Hayvanlar, Doğa, Hava Durumu
    if (/cat|dog|animal|pet|weather|sun|rain|cold|hot|sunny/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Nice! Do you like cats or dogs?`,
          usedPoolWords: []
        };
      } else if (this.level === 'B1') {
        return {
          text: `Animals and nature truly have a calming effect on our lives. Good weather also changes our mood instantly. How does the weather outside look like right now where you are?`,
          usedPoolWords: []
        };
      } else {
        return {
          text: `Nature has an innate ability to restore our equilibrium. The weather often subliminally dictates our daily rhythm and productivity. How does changing weather influence your routine?`,
          usedPoolWords: []
        };
      }
    }

    // 4.7 Teşekkür / Veda
    if (/thank you|thanks|bye|goodbye|see you|have a nice day|good night/i.test(lower)) {
      if (/good night/i.test(lower)) {
        return {
          text: `Good night! Sleep well and see you tomorrow for more English practice! 🌙`,
          usedPoolWords: []
        };
      }
      if (this.level === 'A2') {
        return {
          text: `You are welcome! Have a good day! 😊`,
          usedPoolWords: []
        };
      }
      return {
        text: `You are most welcome! It was a real pleasure chatting with you. Keep practicing English, you're doing amazing! Have a fantastic day ahead! 🌟`,
        usedPoolWords: ['day']
      };
    }

    // 4.8 Kitap / Okuma
    if (/book|read|reading/i.test(lower)) {
      if (this.level === 'A2') {
        return {
          text: `Great! What book do you like?`,
          usedPoolWords: ['book']
        };
      }
    }

    // =========================================================================
    // ÖNCELİK 5: GENEL VE EĞİTİCİ YANIT (Doğal & Akıcı)
    // =========================================================================
    if (this.level === 'A2') {
      const a2Responses = [
        `Speaking of English words, do you know '${poolWordEn}' (${poolWordTr})? Can you make a simple sentence with it?`,
        `That is very interesting! Tell me more in simple words.`,
        `Nice! What else do you like to do in your free time?`,
        `Great sentence! By the way, how was your day today?`
      ];
      return {
        text: a2Responses[Math.floor(Math.random() * a2Responses.length)],
        usedPoolWords: [poolWordEn]
      };
    } else if (this.level === 'B1') {
      const b1Responses = [
        `I see exactly what you mean! It's wonderful how you phrased that thought. If you had the opportunity, how would you develop this further?`,
        `That makes a lot of sense. Communicating clearly in a second language is a huge achievement. What was your main reason for thinking so?`,
        `Fascinating point! In connection with that, how do people around you usually react to such situations?`
      ];
      return {
        text: b1Responses[Math.floor(Math.random() * b1Responses.length)],
        usedPoolWords: []
      };
    } else {
      const b2Responses = [
        `That's an insightful observation. Your ability to articulate that perspective highlights your growing fluency. How would you weigh the trade-offs involved in that?`,
        `A very compelling remark! It invites a deeper discussion about personal habits and social dynamics. Could you elaborate on what led you to that conclusion?`,
        `I appreciate the clarity and nuance in your thought. Exploring diverse angles on this topic is truly rewarding. What would be the next step in your view?`
      ];
      return {
        text: b2Responses[Math.floor(Math.random() * b2Responses.length)],
        usedPoolWords: []
      };
    }
  }

  getIncomprehensibleResponse() {
    if (this.level === 'A2') {
      return {
        text: "I did not understand. Please write simple English! 😊",
        usedPoolWords: [],
        isIncomprehensible: true
      };
    }
    const responses = [
      "I'm not quite sure I understood what you meant! Could you please try writing that again in simpler English? 😊",
      "Demek istediğinizi tam olarak anlayamadım. İngilizce olarak daha sade bir cümleyle tekrar ifade edebilir misiniz?",
      "I didn't catch that clearly. Could you rephrase your sentence in English? For example: 'Today was good' or 'I like reading'."
    ];
    return {
      text: responses[Math.floor(Math.random() * responses.length)],
      usedPoolWords: [],
      isIncomprehensible: true
    };
  }

  cleanTextForSpeech(rawText) {
    if (!rawText || typeof rawText !== 'string') return '';
    let t = rawText;
    // 1. Parantez içindeki Türkçe çevirileri temizle (ör. (kitap), (Deve) vb.)
    t = t.replace(/\s*\([^)]*\)/g, '');
    // 2. Emojileri ve özel sembolleri temizle
    t = t.replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E0}-\u{1F1FF}]/gu, '');
    t = t.replace(/[✓★☆⚡💬💡🔊📚]/g, '');
    // 3. Noktalama ve boşlukları toparla
    t = t.replace(/\s+/g, ' ').trim();
    return t;
  }

  speak(rawText, onStart = null, onEnd = null) {
    if (!this.ttsEnabled || typeof window === 'undefined') {
      if (typeof onEnd === 'function') onEnd();
      return;
    }

    const textToSpeak = this.cleanTextForSpeech(rawText);
    if (!textToSpeak) {
      if (typeof onEnd === 'function') onEnd();
      return;
    }

    if (typeof onStart === 'function') onStart();

    // 1. ÖNCELİK: DESKTOP WINDOWS (C# StandaloneProgram.cs SAPI Language=409 Microsoft Zira)
    // C# bridge üzerinden Windows'un doğrudan Amerikan İngilizcesi kadın sesini (Zira) tetikler.
    if (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function') {
      try {
        window.chrome.webview.postMessage('SPEAK:' + textToSpeak);
        const estMs = Math.max(1600, Math.min(12000, textToSpeak.split(' ').length * 550));
        setTimeout(() => { if (typeof onEnd === 'function') onEnd(); }, estMs);
        return;
      } catch (_) {}
    }

    // 2. ÖNCELİK: ANDROID MOBIL (Android Native TextToSpeech Bridge - Locale.US)
    // Android MainActivity üzerinden telefonun dilinden bağımsız olarak zorunlu US English kadın sesiyle seslendirir.
    if (window.AndroidNativeTTS && typeof window.AndroidNativeTTS.speak === 'function') {
      try {
        window.AndroidNativeTTS.speak(textToSpeak);
        const estMs = Math.max(1600, Math.min(12000, textToSpeak.split(' ').length * 550));
        setTimeout(() => { if (typeof onEnd === 'function') onEnd(); }, estMs);
        return;
      } catch (_) {}
    }

    // 3. ÖNCELİK: DOĞAL AKICI İNGİLİZCE KADIN SESİ (Google Translate US English Kadın Sesi)
    // Bu kaynak "I'm Emma" ifadesini Türkçe gibi değil, kusursuz Amerikan aksanıyla ("Aym Emma") okur!
    if (typeof Audio !== 'undefined' && navigator.onLine) {
      try {
        if (this._currentAudio) {
          try { this._currentAudio.pause(); } catch (_) {}
          this._currentAudio = null;
        }
        const audioUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=${encodeURIComponent(textToSpeak)}`;
        const audio = new Audio(audioUrl);
        this._currentAudio = audio;
        audio.playbackRate = 0.86; // Sakin, tane tane, çok anlaşılır konuşma
        audio.onended = () => { if (typeof onEnd === 'function') onEnd(); };
        audio.onerror = () => { this._fallbackWebSpeech(textToSpeak, onStart, onEnd); };
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            this._fallbackWebSpeech(textToSpeak, onStart, onEnd);
          });
        }
        return;
      } catch (_) {}
    }

    // 4. ÇEVRİMDIŞI WEB SPEECH FALLBACK
    this._fallbackWebSpeech(textToSpeak, onStart, onEnd);
  }

  _fallbackWebSpeech(textToSpeak, onStart, onEnd) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (typeof onEnd === 'function') onEnd();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const runSpeech = () => {
        try {
          const utterance = new SpeechSynthesisUtterance(textToSpeak);
          utterance.lang = 'en-US';

          const bestFemaleVoice = this.findBestFemaleEnglishVoice();
          let hasExplicitFemale = false;

          if (bestFemaleVoice) {
            utterance.voice = bestFemaleVoice;
            this.selectedVoice = bestFemaleVoice;
            hasExplicitFemale = true;
          } else if (this.selectedVoice) {
            utterance.voice = this.selectedVoice;
            hasExplicitFemale = true;
          }

          utterance.rate = 0.88;
          utterance.pitch = 0.96; // Doğal, tok, olgun ve sıcak kadın ses frekansı (tiz/ince değil)
          utterance.volume = 1.0;

          if (typeof onEnd === 'function') {
            utterance.onend = onEnd;
            utterance.onerror = onEnd;
          }

          window.speechSynthesis.speak(utterance);
        } catch (_) {
          if (typeof onEnd === 'function') onEnd();
        }
      };
      setTimeout(runSpeech, 40);
    } catch (_) {
      if (typeof onEnd === 'function') onEnd();
    }
  }

  stopSpeech() {
    if (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function') {
      try { window.chrome.webview.postMessage('STOP_SPEECH'); } catch (_) {}
    }
    if (window.AndroidNativeTTS && typeof window.AndroidNativeTTS.stop === 'function') {
      try { window.AndroidNativeTTS.stop(); } catch (_) {}
    }
    if (this._currentAudio) {
      try { this._currentAudio.pause(); this._currentAudio = null; } catch (_) {}
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
  }

  getSamplePromptsForLevel() {
    if (this.level === 'A2') {
      return [
        "Today was a very busy day for me.",
        "I love drinking coffee in the morning.",
        "My favorite hobby is reading books.",
        "What is your favorite animal?"
      ];
    } else if (this.level === 'B1') {
      return [
        "I think learning languages opens up great opportunities.",
        "Recently, I have been trying to improve my daily routine.",
        "Do you prefer living in a quiet town or a bustling city?",
        "Could you suggest some effective ways to practice vocabulary?"
      ];
    } else {
      return [
        "Artificial intelligence is fundamentally reshaping how we acquire new skills.",
        "Balancing career ambitions with personal well-being is a constant challenge.",
        "What are the most significant cultural differences in your perspective?",
        "I believe that consistent habits yield far greater results than sudden motivation."
      ];
    }
  }

  /**
   * Emma'nın son mesajını analiz eder:
   * 1. Eğer Emma bir soru sormuşsa (mesajda ? varsa), sorunun konusunu tespit edip
   *    kullanıcının seçili İngilizce seviyesine (A2, B1, B2) uygun doğal yanıt cümleleri üretir.
   * 2. Eğer bir soru sorulmamışsa, genel seviye başlatıcı cümleleri döner.
   */
/**
   * Emma'nın son mesajını analiz eder:
   * 1. Eğer Emma bir soru sormuşsa (mesajda ? varsa), sorunun konusunu tespit edip
   *    kullanıcının seçili İngilizce seviyesine (A2, B1, B2) uygun doğal yanıt cümleleri üretir.
   * 2. Eğer bir soru sorulmamışsa, genel seviye başlatıcı cümleleri döner.
   */
  async getAIChatHintAnswers() {
    const msgs = this.messages || [];
    const lastBotMsg = [...msgs].reverse().find(m => m.sender === 'bot' && !m.isError && !(m.text && m.text.startsWith('⚠️')));
    const botText = (lastBotMsg && lastBotMsg.text) ? lastBotMsg.text.trim() : '';
    const lvl = this.level || 'A1';
    const scenario = this.getChatScenarioMeta();
    const cacheKey = `${lvl}|${scenario.id}|${botText}`;

    if (this._aiChatHintCache && this._aiChatHintCache.key === cacheKey && Array.isArray(this._aiChatHintCache.answers) && this._aiChatHintCache.answers.length > 0) {
      return {
        isAnswerToQuestion: true,
        questionTopic: cacheKey,
        answers: this._aiChatHintCache.answers,
        fromCache: true
      };
    }

    const levelRules = {
      A1: 'STRICT A1 (Absolute Beginner): 3 to 7 very simple, basic everyday words per answer. Simple Present or basic "I have / I want / I like / It is" structures ONLY. NO complex words, NO idioms, NO subordinate clauses.',
      A2: 'STRICT A2 (Elementary): 6 to 11 simple, clear everyday words per answer. Basic grammar (present, past, future with will/going to).',
      B1: 'STRICT B1 (Intermediate): 10 to 16 natural conversational words per answer with clear connectors (because, so, although).',
      B2: 'STRICT B2 (Upper-Intermediate): 13 to 22 articulate, natural fluent words per answer with richer vocabulary.'
    };

    const systemPrompt = `You are an English tutor helping a student reply to Emma in a conversation.
Return ONLY valid JSON:
{"answers": ["reply 1", "reply 2", "reply 3"]}
Rules:
1. Give 3 different, natural, directly relevant English replies that the student can send in response to Emma's last message.
2. ${levelRules[lvl] || levelRules.A1}
3. Stay strictly inside the active scenario: ${scenario.id === 'free' ? 'Free everyday conversation' : scenario.shortLabel}.
4. Replies MUST directly answer Emma's exact question or situation (never generic off-topic lines).
5. Return ONLY the 3 student reply strings in English inside "answers".`;

    const userPrompt = `CEFR Level: ${lvl}
Scenario: ${scenario.shortLabel}
Emma's last message: "${botText || 'Hello! How are you?'}"`;

    try {
      const res = await this.callGeminiRawJson(systemPrompt, userPrompt, 220);
      const list = (res && Array.isArray(res.answers))
        ? res.answers.map(s => String(s || '').trim()).filter(Boolean).slice(0, 3)
        : [];
      if (list.length > 0) {
        this._aiChatHintCache = { key: cacheKey, answers: list };
        return {
          isAnswerToQuestion: true,
          questionTopic: cacheKey,
          answers: list,
          fromCache: false
        };
      }
    } catch (_) {}

    return this.getContextualHintAnswers();
  }

  getContextualHintAnswers() {
    const msgs = this.messages || [];
    const lastBotMsg = [...msgs].reverse().find(m => m.sender === 'bot' && !m.isError && !(m.text && m.text.startsWith('⚠️')));
    const botText = (lastBotMsg && lastBotMsg.text) ? lastBotMsg.text : '';

    const hasQuestion = botText.includes('?');

    if (!hasQuestion) {
      return {
        isAnswerToQuestion: false,
        questionTopic: null,
        answers: this.getSamplePromptsForLevel()
      };
    }

    const lower = botText.toLowerCase();

    // Soru cümlesini tebrik ve selamlardan (ör: "That is great!", "Hello!", "Good job!") izole et
    // Böylece önceki cümlelerdeki "great" kelimesi "eat" (yemek) ile karışmaz!
    let targetText = lower;
    const sentences = lower.split(/(?<=[.!?\n])\s+/);
    const questionSentence = [...sentences].reverse().find(s => s.includes('?'));
    if (questionSentence) {
      targetText = questionSentence.trim();
    }

    // 1. Hobiler / Eğlence / Serbest Zaman / Hafta Sonu: "for fun", "free time", "hobbies", "weekend", "like to do"
    if (/\b(fun|hobby|hobbies|free time|spare time|weekend|weekends|leisure|pastime)\b/i.test(targetText) || /what do you like to do|what do you do for fun|what do you enjoy/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'fun_hobbies',
          answers: [
            "In my free time, I like listening to music and watching movies.",
            "I like playing games and walking in the park with my friends.",
            "I enjoy reading books and resting at home.",
            "I like riding my bicycle and spending time outside."
          ]
        };
      } else if (this.level === 'B1') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'fun_hobbies',
          answers: [
            "For fun, I really enjoy photography and exploring new cafes on weekends.",
            "In my spare time, I usually watch English movies and read fascinating novels.",
            "I like staying active; I often go jogging or play sports with friends."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'fun_hobbies',
          answers: [
            "I find engaging in creative hobbies like writing and documentary watching deeply rewarding.",
            "During my leisure hours, I pursue outdoor trekking and cultural exhibitions."
          ]
        };
      }
    }

    // 2. Renkler ve Kıyafetler: "favorite color", "yellow shirt", "what colors"
    if (/\b(color|colors|colour|colours|shirt|clothes|wear|wearing|yellow|blue|red|green|black|white|purple|orange|pink|dress)\b/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'colors_clothes',
          answers: [
            "My favorite color is blue because it is calm and beautiful.",
            "Yes, I have a yellow shirt and I like wearing it in summer.",
            "I like black and white colors because they look very modern.",
            "My favorite color is green because it reminds me of nature."
          ]
        };
      } else if (this.level === 'B1') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'colors_clothes',
          answers: [
            "My favorite color is deep blue; it feels peaceful and elegant.",
            "Yes, I do! I think bright colors like yellow always brighten up my mood.",
            "I tend to wear neutral colors like gray and navy, but I love vibrant accents."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'colors_clothes',
          answers: [
            "I naturally gravitate toward warm earth tones and subtle minimalist palettes.",
            "I appreciate bold contrasts in fashion, though muted shades dominate my wardrobe."
          ]
        };
      }
    }

    // 3. Müzik / Şarkı / Enstrüman: "music", "songs", "instrument", "guitar", "piano"
    if (/\b(music|song|songs|sing|singing|band|instrument|guitar|piano|concert)\b/i.test(targetText) || /listen to/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'music',
          answers: [
            "I love listening to pop and acoustic music while relaxing.",
            "My favorite music is rock and jazz because they have great rhythm.",
            "I don't play an instrument, but I would love to learn the guitar.",
            "Listening to calm music helps me focus when I study."
          ]
        };
      } else if (this.level === 'B1') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'music',
          answers: [
            "I enjoy an eclectic mix of genres, ranging from indie rock to classical melodies.",
            "Listening to instrumental soundtracks helps me concentrate while working."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'music',
          answers: [
            "Music is an integral part of my day; I appreciate ambient compositions with emotional depth."
          ]
        };
      }
    }

    // 4. Yemek, İçecek, Kahvaltı: "breakfast", "coffee", "food", "cook", "eat", "pizza", "tea" (Strict \b!)
    if (/\b(food|foods|breakfast|lunch|dinner|meal|meals|cook|cooking|eat|eating|dish|dishes|coffee|tea|pizza|pasta|fruit|fruits|drink|drinking)\b/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'food',
          answers: [
            "I really love eating fresh fruits and drinking cold orange juice.",
            "My favorite food is Italian pasta with cheese and tomatoes.",
            "I had a warm cup of coffee and eggs for breakfast this morning.",
            "I like cooking simple, delicious meals at home on weekends."
          ]
        };
      } else if (this.level === 'B1') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'food',
          answers: [
            "I usually prefer preparing traditional homemade dishes, though I enjoy Italian pasta too.",
            "Starting my morning with freshly brewed coffee gives me energy for the whole day.",
            "I'm fond of experimenting with different spices and cooking Mediterranean recipes."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'food',
          answers: [
            "I appreciate balanced nutrition and take pleasure in exploring diverse culinary traditions.",
            "Cooking from scratch is therapeutic for me; I especially appreciate authentic Mediterranean flavors."
          ]
        };
      }
    }

    // 5. Seyahat / Şehirler / Ülkeler / Tatil
    if (/\b(travel|traveling|vacation|holiday|trip|visit|visited|country|countries|city|cities|abroad)\b/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'travel',
          answers: [
            "I would love to visit Italy and see historical places one day.",
            "My dream vacation is a peaceful beach where I can relax in the sun.",
            "I like exploring new cities and trying local foods when I travel."
          ]
        };
      } else if (this.level === 'B1') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'travel',
          answers: [
            "Traveling and immersing myself in different cultural landscapes is one of my biggest passions.",
            "I would love to explore Japan to experience both historic traditions and ultra-modern cities."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'travel',
          answers: [
            "Experiencing foreign cultures firsthand broadens one's perspective in an irreplaceable way."
          ]
        };
      }
    }

    // 6. Film / Dizi / Sinema
    if (/\b(movie|movies|film|films|cinema|series|actor|actress|netflix)\b/i.test(targetText) || /watch (movies|films|tv)/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'movies',
          answers: [
            "I love watching comedy and science-fiction movies on weekends.",
            "I watched an exciting action film recently and really enjoyed it.",
            "Watching movies with English subtitles helps me improve my vocabulary."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'movies',
          answers: [
            "I'm drawn to psychological thrillers and thought-provoking documentaries.",
            "Watching films in original English audio has been instrumental for my listening comprehension."
          ]
        };
      }
    }

    // 7. Kitap / Okuma
    if (/\b(book|books|read|reading|novel|novels|author)\b/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'books',
          answers: [
            "Yes, I like reading books about history and interesting stories.",
            "I try to read a few pages of an English book every evening.",
            "Reading books helps me relax and learn new words."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'books',
          answers: [
            "Immersing myself in a compelling book allows me to completely disconnect from daily stress.",
            "I particularly enjoy non-fiction and biographies that explore remarkable life journeys."
          ]
        };
      }
    }

    // 8. Hayvanlar / Evcil Hayvan
    if (/\b(pet|pets|dog|dogs|cat|cats|animal|animals|puppy|kitten)\b/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'animals',
          answers: [
            "I have a lovely cat at home, and I really adore friendly animals.",
            "My favorite animal is a dog because they are loyal, playful, and loving.",
            "I don't have any pets right now, but I would love to adopt a dog in the future."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'animals',
          answers: [
            "I've always believed that having a pet brings incredible warmth and joy to a household.",
            "Although I don't own a pet currently, I am an avid animal lover."
          ]
        };
      }
    }

    // 9. Hava Durumu / Mevsim
    if (/\b(weather|rain|raining|sunny|cold|hot|snow|snowing|windy|season|summer|winter|spring|autumn|fall)\b/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'weather',
          answers: [
            "The weather is very sunny and pleasant here today.",
            "It is a bit cold and cloudy outside today, so I prefer staying warm indoors.",
            "My favorite season is spring because the weather is warm and flowers bloom."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'weather',
          answers: [
            "The weather outside is remarkably crisp and clear today, ideal for a walk.",
            "We have overcast skies today, which creates a rather cozy and reflective atmosphere."
          ]
        };
      }
    }

    // 10. Nerelisin / Nerede yaşıyorsun: "where are you from", "where do you live", "what city", "which country"
    if (/where (are|r) you (from|living|located)|where do you (live|come from)|which (country|city)|what (country|city)/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'origin',
          answers: [
            "I am from Turkey!",
            "I live in Istanbul, Turkey.",
            "I am from Ankara, Turkey."
          ]
        };
      } else if (this.level === 'B1') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'origin',
          answers: [
            "I am originally from Turkey, and I live in Istanbul.",
            "I live in Ankara, Turkey, which has a wonderful culture and history.",
            "I am from Turkey; it is a very beautiful place to live."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'origin',
          answers: [
            "I reside in Istanbul, Turkey, a dynamic city bridging two continents.",
            "I hail from Turkey, where rich cultural heritage and vibrant life meet."
          ]
        };
      }
    }

    // 11. Yaş: "how old are you", "your age"
    if (/how old are you|your age/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'age',
          answers: [
            "I am 25 years old.",
            "I am 28 years old and learning English.",
            "I am 30 years old."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'age',
          answers: [
            "I am in my twenties and enjoying learning English every day.",
            "I am 28 years old, focusing on personal development and communication."
          ]
        };
      }
    }

    // 12. Meslek / İş: "what is your job", "what do you do", "work or study"
    if (/what('s| is) your job|what do you do|work or study|do you work/i.test(targetText) || /\b(job|work|career|study|studying|university|school|office|company|engineer|student)\b/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'job',
          answers: [
            "I work at an office and practice English every day.",
            "I am a student and I study hard.",
            "I work as an engineer in a company."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'job',
          answers: [
            "I work in a creative professional field and actively expand my skills.",
            "I am pursuing my academic studies while improving my English fluency."
          ]
        };
      }
    }

    // 13. Gün / Hal hatır soruları: "how was your day?", "how are you today?", "how's your day going?"
    if (/how (was|is) your day|how are you|how's it going|how are things|how do you do/i.test(targetText)) {
      if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'day',
          answers: [
            "I'm doing great today, thank you! Just practicing English with you.",
            "My day was very good, thank you! I did some work and read a book.",
            "It was a busy day, but I am doing well! How about you?",
            "I had a relaxing day today. I listened to music and rested at home."
          ]
        };
      } else if (this.level === 'B1') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'day',
          answers: [
            "My day has been quite productive so far, thanks for asking! How is yours going?",
            "It was a bit hectic earlier, but everything turned out fine in the end.",
            "I'm feeling energized today and eager to improve my English fluency."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'day',
          answers: [
            "It has been remarkably fulfilling, balancing work commitments with some leisure time.",
            "Everything has been proceeding smoothly, though I have had a rather demanding schedule."
          ]
        };
      }
    }

    // 14. İsim / Tanışma: "what name", "call you", "who are you"
    if (/name|call you|who are you/i.test(targetText)) {
      return {
        isAnswerToQuestion: true,
        questionTopic: 'name',
        answers: [
          "You can call me friend! It's a real pleasure practicing with you.",
          "My name is Alex! I'm excited to practice English with you every day."
        ]
      };
    }

    // 15. Evet / Hayır Soruları (Do you... / Have you... / Can you... / Are you... / Did you... / Would you...)
    if (/^(do you|did you|have you|can you|are you|will you|would you)\b/i.test(targetText) || /\b(do you|did you|have you|can you|are you)\b/i.test(targetText)) {
      if (this.level === 'A1') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'yes_no_a1',
          answers: [
            "Yes, I do.",
            "No, I don't.",
            "Yes, I have it.",
            "No, thank you."
          ]
        };
      } else if (this.level === 'A2') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'yes_no_a2',
          answers: [
            "Yes, I do! I like it very much.",
            "No, not really, maybe next time.",
            "Yes, of course! I can help you.",
            "No, I don't think so."
          ]
        };
      } else if (this.level === 'B1') {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'yes_no_b1',
          answers: [
            "Yes, I do! It has been really helpful for me.",
            "Not at the moment, but I would like to try it soon.",
            "Sure, that sounds like a great idea."
          ]
        };
      } else {
        return {
          isAnswerToQuestion: true,
          questionTopic: 'yes_no_b2',
          answers: [
            "Yes, definitely! It has been an enriching experience for me.",
            "Not currently, although it's something I'm certainly open to exploring.",
            "Indeed, I find that approach very practical and rewarding."
          ]
        };
      }
    }

    // 16. Genel Soru Yanıtı (Herhangi bir diğer ? içeren soru için seviyeye uygun yanıtlar)
    if (this.level === 'A1') {
      return {
        isAnswerToQuestion: true,
        questionTopic: 'general_a1',
        answers: [
          "Yes, please!",
          "That is very nice.",
          "I like it.",
          "Thank you very much."
        ]
      };
    } else if (this.level === 'A2') {
      return {
        isAnswerToQuestion: true,
        questionTopic: 'general_a2',
        answers: [
          "Yes, I think that is a very good idea!",
          "That sounds really interesting and fun!",
          "I agree with you! What do you think about it?",
          "That is a great question. In my opinion, it is very nice."
        ]
      };
    } else if (this.level === 'B1') {
      return {
        isAnswerToQuestion: true,
        questionTopic: 'general_b1',
        answers: [
          "That's a very thoughtful question. From my perspective, it brings great value.",
          "I believe that striking a sensible balance is the most crucial aspect to consider here.",
          "I haven't considered it from that specific angle before, but it makes complete sense."
        ]
      };
    } else {
      return {
        isAnswerToQuestion: true,
        questionTopic: 'general_b2',
        answers: [
          "I appreciate that insightful inquiry. In my view, the advantages significantly outweigh any potential drawbacks.",
          "It largely hinges on individual priorities, though maintaining consistency is arguably paramount."
        ]
      };
    }
  }
}

// Global scope'a ata
if (typeof window !== 'undefined') {
  window.EmmaChatbotEngine = EmmaChatbotEngine;
}
