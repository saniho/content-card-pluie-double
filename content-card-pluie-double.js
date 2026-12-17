/**
 * Content Card Pluie Double
 * ---------------------------------------------------------------------------
 * Carte Lovelace custom (JS pur, sans dépendance) inspirée de l'écran
 * "Pas de précipitations pendant au moins 60 min" : un anneau de 60 graduations
 * (une par minute), colorées selon l'intensité des précipitations prévues,
 * avec icône météo + température au centre.
 *
 * Deux sensors = deux anneaux CONCENTRIQUES dans un seul cercle :
 *   - anneau extérieur = 1re entité de la liste
 *   - anneau intérieur = 2e entité de la liste
 *   - centre unique (icône + température) = entité 'center_entity' (défaut :
 *     la 1re), légende au-dessus du cercle pour différencier les stations.
 *
 * Exemple de configuration :
 *
 *   type: custom:content-card-pluie-double
 *   duration_min: 60        # durée couverte par l'anneau (défaut 60)
 *   ticks: 60               # nombre de graduations par anneau (défaut 60)
 *   tick_length: 14         # longueur des traits en unités SVG (défaut 14,
 *                           # 8 minimum ; chaque anneau intérieur -3)
 *   hide_titles: false      # masque les lignes de légende au-dessus du cercle
 *   show_time_labels: true  # horaires à 1/4, 1/2 et 3/4 du cadran
 *   show_trend: false       # affiche la tendance de température (↑↓)
 *   trend_window_min: 10    # fenêtre de calcul de la tendance (minutes)
 *   dry_threshold: 0.1      # optionnel : valeur ≤ seuil = « sec »
 *                           # (défaut 0.1 mm / 10 %)
 *   scale_max: 0.5          # optionnel : plafond de l'échelle de couleur
 *                           # (défaut : max de la fenêtre, min 0.3 mm)
 *   center_entity: sensor.apimeteomarine_brest   # optionnel
 *   entities:
 *     - entity: sensor.apimeteomarine_brest      # anneau extérieur
 *       name: Brest
 *       temperature: sensor.brest_temperature     # optionnel
 *       feels_like: sensor.brest_feels_like       # optionnel
 *     - entity: sensor.apimeteomarine_dunkerque   # anneau intérieur
 *       name: Dunkerque
 *
 * Attributs de forecast gérés (du plus fin au plus grossier) :
 *   minutely, next_hour, hourly_forecast, forecast_hourly,
 *   precipitation_forecast, forecast
 * Une série dont l'écart médian dépasse 3 h (journalière) est signalée au lieu
 * d'être extrapolée ; `forecast_attribute` force une série précise.
 * Forme des entrées acceptée : nombre brut, ou objet avec
 *   temps  : datetime | time | date | timestamp | hour
 *   valeur : precipitation | rain | precipitation_amount | value | mm |
 *            precipitation_probability | probability | chance
 *
 * Entités weather.* : la prévision n'est plus dans les attributs, elle est
 * demandée au service weather.get_forecasts (hourly puis twice_daily puis
 * daily), mise en cache 10 min et rafraîchie automatiquement.
 * --------------------------------------------------------------------------- */

/** Version du composant (semver), à incrémenter à chaque release. */
const CARD_VERSION = "1.5.0";

const TICKS_DEFAULT = 60;
const DURATION_DEFAULT = 60;
const TICK_LENGTH_DEFAULT = 14;

const CONDITION_ICONS = {
  "clear-day": "mdi:weather-sunny",
  sunny: "mdi:weather-sunny",
  "clear-night": "mdi:weather-night",
  night: "mdi:weather-night",
  partlycloudy: "mdi:weather-partly-cloudy",
  "partly-cloudy": "mdi:weather-partly-cloudy",
  "night-partly-cloudy": "mdi:weather-night-partly-cloudy",
  cloudy: "mdi:weather-cloudy",
  rainy: "mdi:weather-rainy",
  rain: "mdi:weather-rainy",
  pouring: "mdi:weather-pouring",
  drizzle: "mdi:weather-rainy",
  lightning: "mdi:weather-lightning",
  "lightning-rainy": "mdi:weather-lightning-rainy",
  snowy: "mdi:weather-snowy",
  snow: "mdi:weather-snowy",
  "snowy-rainy": "mdi:weather-snowy-rainy",
  sleet: "mdi:weather-snowy-rainy",
  hail: "mdi:weather-hail",
  fog: "mdi:weather-fog",
  haze: "mdi:weather-hazy",
  windy: "mdi:weather-windy",
  "windy-variant": "mdi:weather-windy-variant",
  exceptional: "mdi:weather-alert",
};

/* Échelle de couleur : gris (sec) -> bleu clair -> bleu -> bleu foncé */
const RAIN_STOPS = [
  [0.0, [176, 190, 197]],
  [0.25, [144, 202, 249]],
  [0.6, [41, 182, 246]],
  [1.0, [13, 71, 161]],
];

/* Plancher de l'échelle en mm : sans cela, une fenêtre sans pluie (ou avec
 * seulement 0.1 mm) rendrait l'échelle inutilisable et tous les traits
 * resteraient gris. À 0.3 mm, la couleur bleue apparaît dès la faible pluie. */
const SCALE_MIN_MM = 0.3;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function rainColor(intensity) {
  const x = Math.max(0, Math.min(1, intensity));
  let i = 0;
  while (i < RAIN_STOPS.length - 2 && x > RAIN_STOPS[i + 1][0]) i++;
  const [p0, c0] = RAIN_STOPS[i];
  const [p1, c1] = RAIN_STOPS[i + 1];
  const t = p1 === p0 ? 0 : (x - p0) / (p1 - p0);
  const c = c0.map((v, k) => Math.round(lerp(v, c1[k], t)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function numericState(stateObj) {
  if (!stateObj) return null;
  const s = String(stateObj.state).trim();
  if (s === "" || s === "unknown" || s === "unavailable") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function pickAttr(stateObj, keys) {
  const attrs = (stateObj && stateObj.attributes) || {};
  for (const k of keys) {
    const v = attrs[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
}

const FORECAST_KEYS = [
  "minutely",
  "next_hour",
  "hourly_forecast",
  "forecast_hourly",
  "precipitation_forecast",
  "forecast",
];

/* Entités weather.* : Home Assistant ne publie plus la prévision dans les
 * attributs (depuis 2024.8) ; elle ne récupère que par le service
 * weather.get_forecasts. On demande la série la plus fine en premier. */
const WEATHER_FEATURE_DAILY = 1;
const WEATHER_FEATURE_HOURLY = 2;
const WEATHER_FEATURE_TWICE_DAILY = 4;

const FC_TTL_MS = 10 * 60 * 1000; // rafraîchissement des prévisions
const FC_RETRY_MS = 2 * 60 * 1000; // délai avant nouvelle tentative après échec

/** Types de prévision supportés par une entité weather.*, du plus fin au plus grossier. */
function forecastTypesFor(stateObj) {
  const f =
    Number((stateObj && stateObj.attributes && stateObj.attributes.supported_features)) || 0;
  const out = [];
  if (f & WEATHER_FEATURE_HOURLY) out.push("hourly");
  if (f & WEATHER_FEATURE_TWICE_DAILY) out.push("twice_daily");
  if (f & WEATHER_FEATURE_DAILY) out.push("daily");
  if (!out.length) out.push("hourly", "twice_daily", "daily");
  return out;
}

/** Écart médian entre deux échéances, en ms (null si non calculable). */
function medianStepMs(entries) {
  const times = entries
    .map((e) => e.t)
    .filter((t) => typeof t === "number")
    .sort((a, b) => a - b);
  if (times.length < 2) return null;
  const deltas = [];
  for (let i = 1; i < times.length; i++) deltas.push(times[i] - times[i - 1]);
  deltas.sort((a, b) => a - b);
  const mid = Math.floor(deltas.length / 2);
  return deltas.length % 2
    ? deltas[mid]
    : (deltas[mid - 1] + deltas[mid]) / 2;
}

/** Extrait et normalise la série de prévision de précipitations. */
function parseForecast(stateObj, cfg) {
  const attrs = (stateObj && stateObj.attributes) || {};
  const keys = cfg.forecast_attribute
    ? [cfg.forecast_attribute]
    : FORECAST_KEYS;

  let raw = null;
  let chosenKey = null;
  for (const k of keys) {
    if (Array.isArray(attrs[k]) && attrs[k].length) {
      raw = attrs[k];
      chosenKey = k;
      break;
    }
  }
  if (!raw) return null;
  return buildForecast(raw, cfg, chosenKey);
}

/** Normalise une série brute de prévisions (attribut ou weather.get_forecasts). */
function buildForecast(raw, cfg, chosenKey) {
  const entries = [];
  let valueKey = null;
  const candidates = cfg.value_key
    ? [cfg.value_key]
    : [
        "precipitation",
        "rain",
        "precipitation_amount",
        "value",
        "mm",
        "precipitation_probability",
        "probability",
        "chance",
      ];

  for (const e of raw) {
    if (e === null || e === undefined) continue;

    if (typeof e === "number") {
      entries.push({ t: null, v: e });
      continue;
    }
    if (typeof e !== "object") continue;

    let t = null;
    const ts =
      e.datetime ?? e.time ?? e.date ?? e.timestamp ?? e.hour ?? null;
    if (ts !== null) {
      if (typeof ts === "number") {
        t = ts < 1e12 ? ts * 1000 : ts;
      } else {
        const d = new Date(ts);
        if (!isNaN(d.getTime())) t = d.getTime();
      }
    }

    let v = null;
    for (const c of candidates) {
      const n = Number(e[c]);
      if (e[c] !== null && e[c] !== undefined && e[c] !== "" && Number.isFinite(n)) {
        v = n;
        valueKey = valueKey || c;
        break;
      }
    }
    if (v === null) {
      for (const k of Object.keys(e)) {
        if (/precip|rain/i.test(k)) {
          const n = Number(e[k]);
          if (Number.isFinite(n)) {
            v = n;
            valueKey = valueKey || k;
            break;
          }
        }
      }
    }
    entries.push({ t, v });
  }

  if (!entries.length) return null;

  const step = medianStepMs(entries);
  // Une prévision journalière (ou espacée de 3 h et plus) ne permet pas de
  // remplir un anneau minute de façon fiable : on la signale au lieu de
  // l'extrapoler. `forecast_attribute` reste un choix explicite de l'utilisateur.
  const coarse =
    !cfg.forecast_attribute && step !== null && step > 3 * 3600 * 1000;

  return { entries, valueKey, key: chosenKey, coarse };
}

/** Projette la série sur N ticks allant de "maintenant" à +duration_min. */
function tickValues(fc, nowMs, durationMin, ticks) {
  const stepMs = (durationMin * 60000) / ticks;
  const allTimed = fc.entries.every((e) => e.t !== null);
  const out = [];

  for (let i = 0; i < ticks; i++) {
    const t = nowMs + i * stepMs;
    let v = null;
    if (allTimed) {
      let found = null;
      for (const e of fc.entries) if (e.t <= t) found = e;
      // Ne pas extrapoler au-delà de ~2h après la dernière donnée.
      if (found && t - found.t <= 2 * 3600 * 1000) v = found.v;
    } else if (fc.entries.length) {
      const idx = Math.min(
        fc.entries.length - 1,
        Math.floor((i / ticks) * fc.entries.length)
      );
      v = fc.entries[idx].v;
    }
    out.push(v);
  }
  return out;
}

function forecastHeadline(vals, durationMin, ticks, fc, threshold) {
  if (threshold === undefined || threshold === null) {
    threshold = /prob|chance|percent/i.test(fc.valueKey || "") ? 10 : 0.1;
  }
  const perTick = durationMin / ticks;

  const firstKnown = vals.findIndex((v) => v !== null);
  if (firstKnown === -1) return "Prévision de précipitation indisponible";

  // Les graduations sans donnée ne doivent pas être comptées comme "sec".
  if (firstKnown > 0) {
    const startMin = Math.round(firstKnown * perTick);
    const wetIdx = vals.findIndex((v) => v !== null && v > threshold);
    if (wetIdx !== -1) {
      return `Prévision à partir de +${startMin} min, pluie à +${Math.round(
        wetIdx * perTick
      )} min`;
    }
    return `Prévision à partir de +${startMin} min`;
  }

  let dryStreak = 0;
  let anyWet = false;
  let sawUnknown = false;
  for (const v of vals) {
    if (v === null) {
      sawUnknown = true;
      break;
    }
    if (v > threshold) {
      anyWet = true;
      break;
    }
    dryStreak++;
  }

  // Données absentes en cours de fenêtre : on ne peut annoncer que la durée
  // sèche réellement connue, jamais "au moins X min".
  if (sawUnknown) {
    return `Pas de précipitations pendant ${Math.round(
      dryStreak * perTick
    )} min`;
  }

  if (!anyWet) {
    if (dryStreak >= ticks) {
      return `Pas de précipitations pendant au moins ${durationMin} min`;
    }
    return `Pas de précipitations pendant ${Math.round(
      dryStreak * perTick
    )} min`;
  }
  if (dryStreak === 0) return "Précipitations en cours";
  return `Pas de précipitations pendant ${Math.round(
    dryStreak * perTick
  )} min`;
}

/** Nombre optionnel issu de la config (globale ou par entité) : null si absent. */
function scaleOption(itemCfg, key) {
  if (!itemCfg) return null;
  const v = itemCfg[key];
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function intensityScale(fc, vals, itemCfg) {
  const isProb = /prob|chance|percent/i.test(fc.valueKey || "");
  const known = (vals || []).filter((v) => v !== null);
  const cfgThreshold = scaleOption(itemCfg, "dry_threshold");
  const threshold =
    cfgThreshold !== null && cfgThreshold >= 0
      ? cfgThreshold
      : isProb
        ? 10
        : 0.1;
  const maxVal = known.length ? Math.max(...known) : 0;
  const cfgMax = scaleOption(itemCfg, "scale_max");
  let scaleMax;
  if (cfgMax !== null && cfgMax > threshold) {
    scaleMax = cfgMax;
  } else if (isProb) {
    scaleMax = 100;
  } else {
    scaleMax = Math.max(maxVal, threshold, SCALE_MIN_MM);
  }
  // Jamais de division par zéro (échelle plate si le seuil dépasse le plafond).
  if (scaleMax <= threshold) scaleMax = threshold + 1;
  return { threshold, scaleMax };
}

function getConditionIcon(item, stateObj, hass) {
  if (item.icon) return item.icon;
  const explicit = pickAttr(stateObj, ["icon"]);
  if (explicit && String(explicit).includes(":")) return explicit;
  const cond = item.condition
    ? String(((hass && hass.states[item.condition]) || {}).state || "")
    : String(
        pickAttr(stateObj, ["condition", "weather", "forecast_condition"]) ||
          ""
      );
  const key = cond.trim().toLowerCase().replace(/\s+/g, "-");
  if (CONDITION_ICONS[key]) return CONDITION_ICONS[key];
  if (stateObj && CONDITION_ICONS[String(stateObj.state).toLowerCase()]) {
    return CONDITION_ICONS[String(stateObj.state).toLowerCase()];
  }
  return "mdi:weather-cloudy";
}

function getTemperature(item, hass) {
  if (item.temperature) {
    const n = numericState(hass.states[item.temperature]);
    if (n !== null) {
      const uom =
        hass.states[item.temperature].attributes.unit_of_measurement || "";
      return { value: n, unit: uom.replace("°", "").trim() || "C" };
    }
  }
  const st = hass.states[item.entity];
  const uom = (st && st.attributes.unit_of_measurement) || "";
  if (st && /°|[CF]$/i.test(uom.trim())) {
    const n = numericState(st);
    if (n !== null) return { value: n, unit: uom.replace("°", "").trim() };
  }
  const attr = pickAttr(st, [
    "temperature",
    "current_temperature",
    "temp",
  ]);
  if (attr !== null && Number.isFinite(Number(attr))) {
    return { value: Number(attr), unit: "C" };
  }
  return null;
}

function getFeelsLike(item, hass) {
  if (item.feels_like) {
    const n = numericState(hass.states[item.feels_like]);
    if (n !== null) return n;
  }
  const attr = pickAttr(hass.states[item.entity], [
    "feels_like",
    "apparent_temperature",
    "realfeel",
    "realFeel",
    "temperature_apparent",
  ]);
  const n = attr !== null && Number.isFinite(Number(attr)) ? Number(attr) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Heure compacte (24 h) pour les repères autour du cadran. */
function formatClock(d) {
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

/* -------------------------------------------------------------------------- */

class MeteoDialCard extends HTMLElement {
  static version = CARD_VERSION;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tempHistory = [];
    /** Prévisions récupérées par service pour les entités weather.*. */
    this._fcCache = {};
  }

  setConfig(config) {
    if (!config) {
      throw new Error("Configuration manquante.");
    }
    const raw = Array.isArray(config.entities)
      ? config.entities
      : config.entity
      ? [config.entity]
      : [];
    if (!raw.length) {
      throw new Error("Définissez au moins une entité (entities ou entity).");
    }
    if (raw.length > 2) {
      console.warn(
        "content-card-pluie-double : 2 entités maximum, les suivantes sont ignorées."
      );
    }
    const items = raw
      .slice(0, 2)
      .map((e) => (typeof e === "string" ? { entity: e } : e))
      .filter((e) => e && e.entity);
    if (!items.length) {
      throw new Error("Définissez au moins une entité valide.");
    }
    // Option numérique facultative (absente, vide ou invalide → undefined).
    const optNum = (v) =>
      v === undefined || v === null || v === "" || !Number.isFinite(Number(v))
        ? undefined
        : Number(v);
    this._config = {
      ...config,
      ticks: Math.max(1, Math.floor(Number(config.ticks) || TICKS_DEFAULT)),
      duration_min: Math.max(1, Number(config.duration_min) || DURATION_DEFAULT),
      tick_length: Math.min(
        30,
        Math.max(8, Number(config.tick_length) || TICK_LENGTH_DEFAULT)
      ),
      dry_threshold: optNum(config.dry_threshold),
      scale_max: optNum(config.scale_max),
      hide_titles: config.hide_titles === true || config.hide_titles === "true",
      show_time_labels:
        config.show_time_labels !== false && config.show_time_labels !== "false",
      show_trend: config.show_trend === true || config.show_trend === "true",
      trend_window_min: Math.max(
        1,
        Math.min(60, Number(config.trend_window_min) || 10)
      ),
      items,
    };
    // Nouvelle configuration : les prévisions en cache ne sont plus valables.
    this._fcCache = {};
    this._signature = this._hass ? this._stateSignature(this._hass) : null;
    if (this._hass) this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    const signature = this._stateSignature(hass);
    if (signature !== this._signature) {
      this._signature = signature;
      this._render();
    }
  }

  /** Empreinte des entités utilisées : évite de reconstruire la carte à chaque
   *  mise à jour d'une entité sans rapport. */
  _stateSignature(hass) {
    const ids = new Set();
    for (const item of this._config.items) {
      ids.add(item.entity);
      if (item.temperature) ids.add(item.temperature);
      if (item.feels_like) ids.add(item.feels_like);
      if (item.condition) ids.add(item.condition);
    }
    if (this._config.center_entity) ids.add(this._config.center_entity);
    return [...ids]
      .map((id) => {
        const s = hass.states[id];
        return s ? `${id}:${s.last_updated}:${s.state}` : `${id}:missing`;
      })
      .join("|");
  }

  /** Enregistre une lecture de température dans l'historique. */
  _recordTemp(value) {
    if (value === null || !Number.isFinite(value)) return;
    const now = Date.now();
    this._tempHistory.push({ v: value, t: now });
    // Garder seulement les lectures des 60 dernières minutes.
    const cutoff = now - 60 * 60000;
    this._tempHistory = this._tempHistory.filter((e) => e.t >= cutoff);
  }

  /** Calcule la tendance de température : "up", "down" ou "stable". */
  _calcTrend(currentValue) {
    if (currentValue === null || !Number.isFinite(currentValue)) return null;
    this._recordTemp(currentValue);
    const windowMs = (this._config.trend_window_min || 10) * 60000;
    const now = Date.now();
    const past = this._tempHistory.find((e) => e.t <= now - windowMs);
    if (!past) return null;
    const diff = currentValue - past.v;
    // Seuil de 0.5°C pour considérer un changement significatif.
    if (diff > 0.5) return "up";
    if (diff < -0.5) return "down";
    return "stable";
  }

  connectedCallback() {
    if (this._hass && this._config && !this.shadowRoot.innerHTML) this._render();
    if (!this._boundClick) {
      this._boundClick = (ev) => {
        const target = ev.target.closest
          ? ev.target.closest("[data-entity]")
          : null;
        if (!target) return;
        const entityId = target.dataset.entity;
        const item = this._config.items.find((i) => i.entity === entityId);
        const action = (item && item.tap_action) || "more-info";
        if (action === "none") return;
        this.dispatchEvent(
          new CustomEvent("hass-more-info", {
            detail: { entityId },
            bubbles: true,
            composed: true,
          })
        );
      };
      this.shadowRoot.addEventListener("click", this._boundClick);
    }
    if (!this._minuteTimer) this._scheduleMinuteUpdate();
  }

  /** Recalcule la carte au changement de minute (et non 60 s après le
   *  chargement), pour que l'heure affichée soit toujours celle de l'horloge. */
  _scheduleMinuteUpdate() {
    if (this._minuteTimer) window.clearTimeout(this._minuteTimer);
    const delay = 60000 - (Date.now() % 60000) + 100;
    this._minuteTimer = window.setTimeout(() => {
      this._minuteTimer = null;
      if (!this.isConnected || !this._hass || !this._config) return;
      this._render();
      this._scheduleMinuteUpdate();
    }, delay);
  }

  disconnectedCallback() {
    if (this._minuteTimer) {
      window.clearTimeout(this._minuteTimer);
      this._minuteTimer = null;
    }
  }

  getCardSize() {
    return 3;
  }

  static getStubConfig(hass) {
    const ent = Object.values(hass.states).find(
      (s) =>
        s.entity_id.startsWith("sensor.") &&
        s.attributes &&
        (Array.isArray(s.attributes.forecast) ||
          Array.isArray(s.attributes.hourly_forecast))
    );
    return ent ? { entities: [ent.entity_id] } : { entities: ["sensor.example"] };
  }

  /** Éditeur visuel de configuration (formulaire Lovelace). */
  static getConfigElement() {
    return document.createElement("content-card-pluie-double-editor");
  }

  /* ---------------- Prévision des entités weather.* ---------------------- */

  /**
   * Série de prévision d'une entité `weather.*`. Home Assistant ne publie plus
   * la prévision dans les attributs : elle doit être demandée au service
   * `weather.get_forecasts`. La valeur est mise en cache et rafraîchie toutes
   * les 10 minutes (le premier appel est asynchrone, la carte se réaffiche
   * dès la réponse).
   */
  _serviceForecast(item, stateObj) {
    const id = item.entity;
    if (!id.startsWith("weather.")) return null;
    // forecast_attribute = choix explicite de l'utilisateur : on ne devine pas.
    if (this._config.forecast_attribute) return null;

    const entry = this._fcEntry(id);
    const now = Date.now();
    if (entry.fc && now - entry.at < FC_TTL_MS) return entry.fc;
    if (entry.fetching) return entry.fc;
    if (!entry.fc && entry.failAt && now - entry.failAt < FC_RETRY_MS) {
      return null;
    }
    this._fetchForecast(item, stateObj, entry);
    return entry.fc;
  }

  _fcEntry(id) {
    if (!this._fcCache[id]) {
      this._fcCache[id] = {
        fc: null,
        at: 0,
        failAt: 0,
        fetching: false,
        failed: false,
      };
    }
    return this._fcCache[id];
  }

  /** true tant que la prévision d'une entité weather.* est en cours de chargement. */
  _forecastLoading(item) {
    const id = item.entity;
    if (!id.startsWith("weather.")) return false;
    if (this._config.forecast_attribute) return false;
    const entry = this._fcCache[id];
    return !!entry && !entry.fc && !entry.failed;
  }

  /** Interroge weather.get_forecasts, type par type (hourly puis daily…). */
  _fetchForecast(item, stateObj, entry) {
    const hass = this._hass;
    const id = item.entity;
    if (!hass || typeof hass.callService !== "function") {
      entry.failed = true;
      return;
    }
    entry.fetching = true;
    const types = forecastTypesFor(stateObj);

    const attempt = (i) => {
      if (i >= types.length) {
        entry.fetching = false;
        entry.failed = true;
        entry.failAt = Date.now();
        if (this.isConnected) this._render();
        return;
      }
      const type = types[i];
      Promise.resolve(
        hass.callService(
          "weather",
          "get_forecasts",
          { entity_id: id, type },
          undefined,
          false,
          true
        )
      )
        .then((res) => {
          const payload = (res && res.response) || res || {};
          const box = payload[id];
          const raw = box && box.forecast;
          const fc =
            Array.isArray(raw) && raw.length
              ? buildForecast(raw, this._config, `weather.get_forecasts:${type}`)
              : null;
          if (fc) {
            entry.fc = fc;
            entry.at = Date.now();
            entry.failed = false;
            entry.fetching = false;
            if (this.isConnected) this._render();
            return;
          }
          attempt(i + 1);
        })
        .catch(() => attempt(i + 1));
    };
    attempt(0);
  }

  /* ---------------------------------------------------------------------- */

  /** Géométrie des anneaux : 0 = extérieur, 1 = intérieur, 2 = encore plus intérieur. */
  _rings(n) {
    const rings = [];
    const base = this._config.tick_length; // longueur des traits (défaut 14)
    let rOut = 96;
    for (let i = 0; i < n; i++) {
      const thick = Math.max(8, base - i * 3);
      const rIn = rOut - thick;
      rings.push({
        y: 100 - rOut,
        h: thick,
        width: Math.max(3, 5 - i),
        rIn,
      });
      rOut = rIn - 8;
    }
    return rings;
  }

  _renderTicks(vals, ring, cfg, fc) {
    const { threshold, scaleMax } = intensityScale(fc, vals, cfg);
    const angleStep = 360 / cfg.ticks;
    const x = 100 - ring.width / 2;
    // Longueur minimale d'un tick (sec/inconnu) rapportée à la hauteur de l'anneau.
    const MIN_FACTOR = 0.45;
    // Bord intérieur de l'anneau : les ticks grandissent vers l'extérieur.
    const innerEdge = ring.y + ring.h;
    let html = "";
    for (let i = 0; i < cfg.ticks; i++) {
      const v = vals ? vals[i] : null;
      const unknown = v === null;
      const dry = !unknown && v <= threshold;
      const className = unknown ? "unknown" : dry ? "dry" : "wet";
      // Longueur proportionnelle à l'intensité : sec = MIN_FACTOR, pluie max = 1.
      let factor;
      if (unknown || dry) {
        factor = MIN_FACTOR;
      } else {
        const intensity = Math.min(
          1,
          Math.max(0, (v - threshold) / (scaleMax - threshold))
        );
        factor = MIN_FACTOR + intensity * (1 - MIN_FACTOR);
      }
      const h = Math.max(3, Math.round(ring.h * factor));
      const y = Math.max(0, innerEdge - h); // ancrage bord intérieur, croissance vers l'extérieur
      const fill =
        unknown || dry
          ? "var(--dt-empty)"
          : rainColor((v - threshold) / (scaleMax - threshold));
      html += `<rect class="${className}"
        x="${x}" y="${y}" width="${ring.width}" height="${h}" rx="${
        ring.width / 2
      }"
        transform="rotate(${(i * angleStep).toFixed(2)} 100 100)"
        fill="${fill}"></rect>`;
    }
    return html;
  }

  _renderGlyph(activeRing, total) {
    const r1 = 9;
    const r2 = 4.5;
    const c1 = activeRing === 0 ? "on" : "off";
    const c2 = activeRing === 1 ? "on" : "off";
    if (total === 1) {
      return `<svg class="glyph" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="${r1}" class="${c1}"></circle></svg>`;
    }
    return `<svg class="glyph" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="${r1}" class="${c1}"></circle>
      <circle cx="12" cy="12" r="${r2}" class="${c2}"></circle></svg>`;
  }

  _renderCircle() {
    const hass = this._hass;
    const cfg = this._config;
    const items = cfg.items;
    const now = Date.now();
    const centerItem =
      items.find((i) => i.entity === cfg.center_entity) || items[0];
    const rings = this._rings(items.length);

    const data = items.map((item) => {
      const stateObj = hass.states[item.entity];
      if (!stateObj) {
        return {
          item,
          stateObj: null,
          headline: `Entité introuvable : ${item.entity}`,
          vals: null,
          temp: null,
        };
      }
      const fc =
        parseForecast(stateObj, cfg) || this._serviceForecast(item, stateObj);
      let vals = null;
      let headline = this._forecastLoading(item)
        ? "Chargement de la prévision…"
        : "Prévision de précipitation indisponible";
      if (fc) {
        if (fc.coarse) {
          headline = "Prévision trop peu détaillée (minute/heure requise)";
        } else {
          const itemCfg = { ...cfg, ...item };
          vals = tickValues(fc, now, cfg.duration_min, cfg.ticks);
          const { threshold } = intensityScale(fc, vals, itemCfg);
          headline = forecastHeadline(
            vals,
            cfg.duration_min,
            cfg.ticks,
            fc,
            threshold
          );
        }
      }
      return {
        item,
        stateObj,
        fc,
        vals,
        headline,
        temp: getTemperature(item, hass),
      };
    });

    /* --- anneaux --- */
    let ticksHtml = "";
    data.forEach((d, i) => {
      ticksHtml += d.fc
        ? this._renderTicks(d.vals, rings[i], { ...cfg, ...d.item }, d.fc)
        : this._renderTicks(null, rings[i], cfg, { valueKey: "" });
    });

    /* --- légende (masquée si hide_titles) --- */
    const legendHtml = cfg.hide_titles
      ? ""
      : data
          .map(
            (d, i) => `
        <div class="legend-row" data-entity="${d.item.entity}">
          <div class="l-top">
            ${this._renderGlyph(i, items.length)}
            <span class="l-name">${
              d.item.name ||
              (d.stateObj && d.stateObj.attributes.friendly_name) ||
              d.item.entity
            }</span>
            <span class="l-temp">${
              d.temp ? `${Math.round(d.temp.value)}°` : "–"
            }</span>
          </div>
          <div class="l-head">${d.headline}</div>
        </div>`
          )
          .join("");

    /* --- centre --- */
    const centerData = data.find((d) => d.item === centerItem) || data[0];
    const centerState = centerData.stateObj;
    const temp = centerData.temp;
    const feels = getFeelsLike(centerItem, hass);
    const icon = centerState
      ? getConditionIcon(centerItem, centerState, hass)
      : "mdi:weather-cloudy";
    const status =
      centerState &&
      (centerState.state === "unavailable" || centerState.state === "unknown")
        ? `<div class="subtitle">Entité indisponible</div>`
        : "";

    const lastRIn = rings[rings.length - 1].rIn;
    // Le SVG est réduit de 9 % de chaque côté pour laisser la place aux
    // horaires ; le centre doit suivre la même échelle.
    const svgInset = 9;
    const insetPct = Math.max(
      6,
      50 - ((lastRIn - 5) / 100) * (50 - svgInset)
    );
    const centerPct = 100 - 2 * insetPct;
    const timeLabels = cfg.show_time_labels
      ? [0.25, 0.5, 0.75]
          .map((f, i) => {
            const t = new Date(now + f * cfg.duration_min * 60000);
            return `<span class="t-label q${i + 1}" aria-hidden="true">${formatClock(
              t
            )}</span>`;
          })
          .join("")
      : "";
    // Taille du centre calculée pour que icône + température + espacement
    // tiennent dans la largeur disponible, y compris avec « -12°C » (la ligne
    // déborderait sinon sur l'anneau intérieur).
    const tempText = temp ? String(Math.round(temp.value)) : "–";
    const tempEm = temp
      ? tempText.replace("-", "").length * 0.72 +
        (tempText.startsWith("-") ? 0.4 : 0) +
        0.45 +
        (temp.unit ? 0.28 : 0)
      : 0.6;
    const gapCqw = 2.5;
    const tempSize = Math.max(
      7,
      Math.min(19.7, (centerPct - 4 - gapCqw) / (0.9 + tempEm))
    );
    const tempCqw = tempSize.toFixed(1);
    const iconCqw = (tempSize * 0.9).toFixed(1);
    const subCqw = (tempSize * 0.32).toFixed(1);

    // Tendance de température (optionnelle).
    const trend =
      cfg.show_trend && temp ? this._calcTrend(temp.value) : null;
    const trendHtml = trend
      ? `<span class="trend trend-${trend}">${
          trend === "up" ? "↑" : trend === "down" ? "↓" : "→"
        }</span>`
      : "";

    return `
      <div class="dial">
        ${legendHtml ? `<div class="legend">${legendHtml}</div>` : ""}
        <div class="ring" data-entity="${centerItem.entity}">
          <svg viewBox="0 0 200 200" aria-hidden="true">${ticksHtml}</svg>
          ${timeLabels}
          <div class="now">
            <span>${
              cfg.show_time_labels ? formatClock(new Date(now)) : "EN COURS"
            }</span>
            <i class="now-line"></i>
          </div>
          <div class="center" style="inset: ${insetPct}%; --dt-temp-size: ${tempCqw}cqw; --dt-sub-size: ${subCqw}cqw">
            <div class="main">
              <ha-icon icon="${icon}"
                style="--mdc-icon-size: ${iconCqw}cqw"></ha-icon>
              ${
                temp
                  ? `<div class="temp">${Math.round(temp.value)}°${trendHtml}<span>${
                      temp.unit
                    }</span></div>`
                  : `<div class="temp">–</div>`
              }
            </div>
            ${
              feels !== null
                ? `<div class="subtitle" style="font-size: ${subCqw}cqw">Ressenti ${Math.round(
                    feels
                  )}°</div>`
                : status
            }
          </div>
        </div>
      </div>`;
  }

  _render() {
    if (!this._config || !this._hass || !this.shadowRoot) return;
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card { display: block; }
        .card {
          --dt-empty: var(--secondary-text-color, #cfd8dc);
          padding: 12px 12px 4px;
          display: flex;
          flex-wrap: wrap;
          gap: 8px 24px;
          justify-content: space-evenly;
          align-items: flex-start;
        }
        .dial {
          flex: 1 1 260px;
          max-width: 380px;
          min-width: 240px;
          text-align: center;
          padding: 4px 0 8px;
        }
        .legend {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-bottom: 10px;
          text-align: left;
        }
        .legend-row {
          cursor: pointer;
          padding: 6px 8px;
          border-radius: 8px;
        }
        .legend-row:hover { background: var(--secondary-background-color, rgba(0,0,0,.04)); }
        .l-top {
          display: flex;
          align-items: center;
          gap: 7px;
        }
        .glyph {
          width: 16px;
          height: 16px;
          flex: none;
        }
        .glyph circle {
          fill: none;
          stroke-width: 2.5;
        }
        .glyph circle.on { stroke: var(--primary-text-color); }
        .glyph circle.off { stroke: var(--secondary-text-color); opacity: .3; }
        .l-name {
          font-weight: 700;
          font-size: .95rem;
          color: var(--primary-text-color);
        }
        .l-temp {
          font-weight: 600;
          font-size: .95rem;
          color: var(--primary-text-color);
          margin-left: auto;
        }
        .l-head {
          font-size: .92rem;
          line-height: 1.3;
          color: var(--primary-text-color);
          opacity: .85;
          margin-top: 1px;
          padding-left: 23px;
        }
        .now {
          position: absolute;
          top: 0;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          flex-direction: column;
          align-items: center;
          color: var(--primary-text-color);
          pointer-events: none;
          z-index: 1;
        }
        .now span {
          font-size: 0.8rem;
          font-weight: 700;
          letter-spacing: 0.02em;
          font-variant-numeric: tabular-nums;
          line-height: 1;
        }
        .now-line {
          display: block;
          width: 2px;
          height: max(4px, calc(9cqw - 15px));
          background: var(--primary-text-color);
          margin-top: 2px;
        }
        .ring {
          position: relative;
          width: 100%;
          max-width: 360px;
          aspect-ratio: 1 / 1;
          margin: 0 auto;
          container-type: inline-size;
          cursor: pointer;
        }
        .ring svg {
          position: absolute;
          inset: 9%;
          width: 82%;
          height: 82%;
        }
        .ring svg rect {
          opacity: var(--dt-tick-opacity, 0.9);
        }
        .ring svg rect.dry {
          opacity: var(--dt-tick-dry-opacity, 0.4);
        }
        .ring svg rect.unknown {
          opacity: var(--dt-tick-unknown-opacity, 0.15);
        }
        .t-label {
          position: absolute;
          transform: translate(-50%, -50%);
          font-size: 0.62rem;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          color: var(--secondary-text-color);
          white-space: nowrap;
          pointer-events: none;
        }
        .t-label.q1 {
          left: 95.5%;
          top: 50%;
        }
        .t-label.q2 {
          left: 50%;
          top: 95.5%;
        }
        .t-label.q3 {
          left: 4.5%;
          top: 50%;
        }
        .center {
          position: absolute;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 4px;
          pointer-events: none;
        }
        .main {
          display: flex;
          align-items: center;
          gap: 2.5cqw;
        }
        .main ha-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--state-icon-color, var(--primary-text-color));
        }
        .temp {
          font-size: 2.4rem;
          font-size: var(--dt-temp-size, 24cqw);
          font-weight: 800;
          line-height: 1;
          color: var(--primary-text-color);
        }
        .temp span {
          font-size: .42em;
          font-weight: 600;
          vertical-align: super;
        }
        .trend {
          font-size: .55em;
          font-weight: 700;
          margin-left: 2px;
          vertical-align: super;
        }
        .trend-up { color: #ff7043; }
        .trend-down { color: #42a5f5; }
        .trend-stable { color: var(--secondary-text-color); }
        .subtitle {
          font-size: 1rem;
          font-size: var(--dt-sub-size, 7cqw);
          color: var(--primary-text-color);
        }
        code { font-size: 0.8em; }
        @media (max-width: 420px) {
          .dial { min-width: 220px; }
        }
      </style>
      <ha-card>
        <div class="card">
          ${this._renderCircle()}
        </div>
      </ha-card>`;
  }
}

/* ---------------------- Éditeur de configuration ------------------------- */

function cfgEscape(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function cfgSetPath(obj, path, value) {
  const parts = path.split(".");
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof o[parts[i]] !== "object" || o[parts[i]] === null) {
      o[parts[i]] = {};
    }
    o = o[parts[i]];
  }
  const last = parts[parts.length - 1];
  if (value === undefined || value === null) delete o[last];
  else o[last] = value;
}

class MeteoDialCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  setConfig(config) {
    const c = { ...(config || {}) };
    let items = Array.isArray(c.entities) ? c.entities : [];
    if (!items.length && c.entity) items = [c.entity];
    items = items.map((e) => (typeof e === "string" ? { entity: e } : { ...e }));
    c.entities = items;
    delete c.entity;
    this._config = c;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._syncPickers();
  }

  _emit() {
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: this._config },
        bubbles: true,
        composed: true,
      })
    );
  }

  _render() {
    if (!this._config || !this.shadowRoot) return;
    const c = this._config;
    const e0 = c.entities[0] || {};
    const e1 = c.entities[1] || {};
    const has2 = c.entities.length > 1;

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        .editor { display: flex; flex-direction: column; gap: 10px; }
        .section {
          font-weight: 700;
          font-size: .85rem;
          color: var(--primary-text-color);
          border-bottom: 1px solid var(--divider-color, rgba(0,0,0,.12));
          padding-bottom: 4px;
          margin-top: 6px;
        }
        .field { display: flex; flex-direction: column; gap: 4px; }
        .field > label {
          font-size: .75rem;
          color: var(--secondary-text-color);
        }
        .row { display: flex; gap: 10px; }
        .row .field { flex: 1; }
        .check {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: .85rem;
          color: var(--primary-text-color);
          cursor: pointer;
        }
        .check input { width: 16px; height: 16px; }
        input[type="text"], input[type="number"] {
          font: inherit;
          padding: 8px 10px;
          border: 1px solid var(--input-idle-background-color, #ccc);
          border-radius: 6px;
          background: var(--card-background-color, #fff);
          color: var(--primary-text-color, #212121);
        }
        input:focus { outline: 2px solid var(--primary-color, #03a9f4); }
        ha-entity-picker { display: block; }
        .version {
          margin-top: 4px;
          font-size: .7rem;
          text-align: right;
          color: var(--secondary-text-color);
        }
      </style>
      <div class="editor">
        <div class="section">Anneau extérieur</div>
        <div class="field">
          <label>Entité météo (requis)</label>
          <ha-entity-picker data-path="entities.0.entity"></ha-entity-picker>
        </div>
        <div class="field">
          <label>Nom affiché (optionnel)</label>
          <input type="text" data-path="entities.0.name"
            placeholder="Ex. Brest" value="${cfgEscape(e0.name || "")}">
        </div>

        <label class="check">
          <input type="checkbox" data-toggle="ring2" ${has2 ? "checked" : ""}>
          Afficher un 2ᵉ anneau (intérieur)
        </label>
        ${
          has2
            ? `
        <div class="section">Anneau intérieur</div>
        <div class="field">
          <label>Entité météo</label>
          <ha-entity-picker data-path="entities.1.entity"></ha-entity-picker>
        </div>
        <div class="field">
          <label>Nom affiché (optionnel)</label>
          <input type="text" data-path="entities.1.name"
            placeholder="Ex. Dunkerque" value="${cfgEscape(e1.name || "")}">
        </div>`
            : ""
        }

        <div class="section">Centre du cercle</div>
        <div class="field">
          <label>Entité du centre (défaut : anneau extérieur)</label>
          <ha-entity-picker data-path="center_entity"></ha-entity-picker>
        </div>

        <div class="section">Réglages de l'anneau</div>
        <div class="row">
          <div class="field">
            <label>Durée (min)</label>
            <input type="number" min="10" max="240" data-path="duration_min"
              value="${c.duration_min ?? 60}">
          </div>
          <div class="field">
            <label>Graduations</label>
            <input type="number" min="12" max="120" data-path="ticks"
              value="${c.ticks ?? 60}">
          </div>
          <div class="field">
            <label>Longueur traits</label>
            <input type="number" min="8" max="30" data-path="tick_length"
              value="${c.tick_length ?? 14}">
          </div>
        </div>
        <div class="row">
          <div class="field">
            <label>Seuil « sec » (mm ou %)</label>
            <input type="number" min="0" step="0.05" data-path="dry_threshold"
              placeholder="auto : 0.1 mm / 10 %"
              value="${c.dry_threshold ?? ""}">
          </div>
          <div class="field">
            <label>Échelle max (mm ou %)</label>
            <input type="number" min="0" step="0.05" data-path="scale_max"
              placeholder="auto : max de la fenêtre"
              value="${c.scale_max ?? ""}">
          </div>
        </div>

        <div class="section">Affichage</div>
        <label class="check">
          <input type="checkbox" data-toggle="show_time_labels" ${
            c.show_time_labels !== false && c.show_time_labels !== "false"
              ? "checked"
              : ""
          }>
          Afficher les horaires autour du cercle
        </label>
        <label class="check">
          <input type="checkbox" data-toggle="hide_titles" ${
            c.hide_titles ? "checked" : ""
          }>
          Masquer les titres au-dessus du cercle
        </label>
        <label class="check">
          <input type="checkbox" data-toggle="show_trend" ${
            c.show_trend === true || c.show_trend === "true" ? "checked" : ""
          }>
          Afficher la tendance de température (↑↓)
        </label>

        <div class="version">Pluie Double v${CARD_VERSION}</div>
      </div>`;

    this._wire();
    this._syncPickers();
  }

  _wire() {
    const chk = this.shadowRoot.querySelector('[data-toggle="ring2"]');
    if (chk) {
      chk.addEventListener("change", () => {
        if (chk.checked) {
          if (this._config.entities.length < 2) {
            this._config.entities.push({ entity: "" });
          }
        } else {
          this._config.entities.splice(1, 1);
        }
        this._render();
        this._emit();
      });
    }

    const hideTitles = this.shadowRoot.querySelector(
      '[data-toggle="hide_titles"]'
    );
    if (hideTitles) {
      hideTitles.addEventListener("change", () => {
        if (hideTitles.checked) this._config.hide_titles = true;
        else delete this._config.hide_titles;
        this._emit();
      });
    }

    const timeLabels = this.shadowRoot.querySelector(
      '[data-toggle="show_time_labels"]'
    );
    if (timeLabels) {
      timeLabels.addEventListener("change", () => {
        if (timeLabels.checked) delete this._config.show_time_labels;
        else this._config.show_time_labels = false;
        this._emit();
      });
    }

    const showTrend = this.shadowRoot.querySelector(
      '[data-toggle="show_trend"]'
    );
    if (showTrend) {
      showTrend.addEventListener("change", () => {
        if (showTrend.checked) this._config.show_trend = true;
        else delete this._config.show_trend;
        this._emit();
      });
    }

    this.shadowRoot.querySelectorAll("[data-path]").forEach((el) => {
      const isPicker = el.tagName === "HA-ENTITY-PICKER";
      const ev = isPicker ? "value-changed" : "input";
      el.addEventListener(ev, (e) => {
        let value;
        if (isPicker) {
          value = (e.detail && e.detail.value) || "";
        } else if (el.type === "number") {
          value = el.value === "" ? undefined : Number(el.value);
        } else {
          value = el.value;
        }
        cfgSetPath(this._config, el.dataset.path, value);
        this._emit();
      });
    });
  }

  /** Transmet hass/valeur aux pickers (uniquement après upgrade des custom elements). */
  _syncPickers() {
    if (!this._config || !this.shadowRoot) return;
    this.shadowRoot.querySelectorAll("ha-entity-picker").forEach((p) => {
      const path = p.dataset.path;
      const parts = path.split(".");
      let val;
      try {
        val = parts.reduce((o, k) => (o == null ? o : o[k]), this._config);
      } catch (_) {
        val = undefined;
      }
      const apply = () => {
        if (!this.shadowRoot.contains(p)) return;
        if (this._hass) p.hass = this._hass;
        p.value = val || null;
      };
      if (customElements.get("ha-entity-picker")) apply();
      else customElements.whenDefined("ha-entity-picker").then(apply);
    });
  }
}

customElements.define("content-card-pluie-double-editor", MeteoDialCardEditor);

console.info(
  `%c CONTENT-CARD-PLUIE-DOUBLE %c v${CARD_VERSION} `,
  "color:#fff;background:#0288d1;font-weight:700;border-radius:3px 0 0 3px;padding:2px 4px",
  "color:#0288d1;background:#e1f5fe;border-radius:0 3px 3px 0;padding:2px 4px"
);

if (!window.customCards) window.customCards = [];
window.customCards.push({
  type: "content-card-pluie-double",
  name: "Pluie Double",
  description:
    "Anneau de précipitations (60 min) avec température — 1 ou 2 anneaux concentriques",
  preview: true,
});

customElements.define("content-card-pluie-double", MeteoDialCard);
