# 🌧️ Pluie Double — Content Card pour Home Assistant

Carte Lovelace **custom en JavaScript pur** (aucune dépendance), inspirée de
l'écran « Pas de précipitations pendant au moins 60 min » : un anneau de
graduations (une par minute) colorées selon l'intensité des précipitations
prévues, avec icône météo et température au centre.

Avec **deux sensors météo**, les deux séries s'affichent en **anneaux
concentriques** dans un seul cercle : l'anneau extérieur pour la 1re entité,
l'anneau intérieur pour la 2e, et une légende différenciée au-dessus.

![Capture d'écran](screenshot.png)

## Fonctionnalités

- ⭕ **1 ou 2 anneaux concentriques** (extérieur / intérieur) dans un seul cercle
- 🌊 **Entités `weather.*` prises en charge** : la prévision est récupérée
  automatiquement via `weather.get_forecasts` (Home Assistant ne la met plus
  dans les attributs)
- 🌦️ **Titre dynamique** : « Pas de précipitations pendant au moins 60 min »,
  « Pas de précipitations pendant 40 min » ou « Précipitations en cours »
- 🎨 **Couleur d'intensité** : gris (sec) → bleu clair → bleu foncé (pluie)
- 📏 **Longueur variable** : les graduations grandissent vers l'extérieur selon l'intensité (sec = court, pluie forte = pleine longueur)
- 🌡️ **Centre unique** : icône météo, température, ressenti
- 📈 **Tendance température** : flèche ↑ (montée) / ↓ (descente) / → (stable) à côté de la température (optionnelle)
- 🏷️ **Légende** : nom de la station, température, prévision, pastille
  indiquant l'anneau concerné (masquable)
- 🕒 **Horaires** : heure actuelle à 12 h, puis 1/4, 1/2 et 3/4 du cadran,
  recalés au changement de minute (désactivable)
- ⏱️ Trait marquant **maintenant** à 12 h
- 🖱️ Clic sur une ligne de légende ou sur le cercle → popup *more-info*
- 🎛️ **Éditeur visuel** dans Lovelace (aucun YAML obligatoire)
- 🏷️ **Version** affichée dans l'éditeur et dans la console du navigateur
- 🌓 Compatible thème clair / sombre (variables de thème HA)

## Installation

### Option A — Marketplace (Home Assistant 2026.11 et plus)

1. **Paramètres → Marketplace → Ajouter depuis un lien**
2. Entrez `https://github.com/saniho/content-card-pluie-double`
3. Si le type est demandé, choisissez **Dashboard** → **Ajouter**
4. Ouvrez la fiche **Pluie Double** → **Installer**, puis rechargez le navigateur

### Option A bis — HACS (Home Assistant 2026.10 et plus anciens)

1. HACS → menu **⋮** → **Dépôts personnalisés**
2. Entrez `https://github.com/saniho/content-card-pluie-double`,
   catégorie **Lovelace** → **Ajouter**
3. Recherchez **Pluie Double** → **Télécharger** → redémarrez Lovelace

### Option B — Manuel

1. Copiez `content-card-pluie-double.js` dans `config/www/`
2. Lovelace → menu **⋮** → **Ressources** → **Ajouter une ressource** :
   - URL : `/local/content-card-pluie-double.js`
   - Type : **JavaScript Module**
3. Rechargez la page

## Configuration

### Éditeur visuel

**Ajouter une carte** → recherchez **Pluie Double** → le formulaire propose :

- l'entité de l'**anneau extérieur** + son nom affiché
- une case **Afficher un 2ᵉ anneau (intérieur)** + ses champs
- l'entité du **centre** (défaut : anneau extérieur)
- les **réglages** : durée, graduations, longueur des traits
- **afficher les horaires** autour du cercle
- **masquer les titres** au-dessus du cercle
- la **version** du composant en bas du formulaire

### YAML

```yaml
type: custom:content-card-pluie-double
entities:
  - entity: sensor.apimeteomarine_brest     # anneau extérieur
    name: Brest
    temperature: sensor.brest_temperature   # optionnel
    feels_like: sensor.brest_feels_like     # optionnel
  - entity: sensor.apimeteomarine_dunkerque # anneau intérieur
    name: Dunkerque
center_entity: sensor.apimeteomarine_brest  # optionnel
duration_min: 60
ticks: 60
tick_length: 14
show_time_labels: true   # horaires à 1/4, 1/2 et 3/4 du cadran
hide_titles: false   # true = masque la légende au-dessus du cercle
show_trend: true     # affiche la tendance de température (↑↓)
trend_window_min: 10 # fenêtre de calcul de la tendance (minutes)
dry_threshold: 0.1   # optionnel : valeur ≤ ce seuil = « sec » (0.1 mm / 10 %)
scale_max: 0.5       # optionnel : plafond de l'échelle de couleur
```

## Options

| Option | Niveau | Défaut | Description |
| --- | --- | --- | --- |
| `entities` | global | — | Liste de 1 à 2 entités (objet ou `entity_id` simple) ; au-delà de 2, un avertissement console et les entités en trop sont ignorées |
| `entities[].name` | entité | `friendly_name` | Nom affiché dans la légende |
| `entities[].temperature` | entité | état de l'entité | Entité dédiée pour la température |
| `entities[].feels_like` | entité | attribut de l'entité | Entité dédiée pour le ressenti |
| `entities[].condition` | entité | attribut `condition` | Entité donnant la condition météo (icône) |
| `entities[].icon` | entité | auto | Icône MDI forcée (ex. `mdi:weather-sunny`) |
| `entities[].forecast_attribute` | entité | auto | Nom exact de l'attribut de prévision |
| `entities[].value_key` | entité | auto | Clé de la valeur (mm, probabilité…) |
| `entities[].tap_action` | entité | `more-info` | `more-info` ou `none` |
| `center_entity` | global | 1re entité | Entité du centre du cercle |
| `duration_min` | global | `60` | Durée couverte par l'anneau (minutes) |
| `ticks` | global | `60` | Nombre de graduations par anneau |
| `tick_length` | global | `14` | Longueur des traits (unités SVG, 8 à 30) |
| `hide_titles` | global | `false` | Masque les lignes de légende (nom, température, prévision) au-dessus du cercle |
| `show_time_labels` | global | `true` | Affiche l'heure actuelle à 12 h puis l'heure à 1/4, 1/2 et 3/4 du cadran (heures absolues, recalculées au changement de minute) |
| `show_trend` | global | `false` | Affiche la tendance de température (↑ montée / ↓ descente / → stable) à côté de la température dans le centre |
| `trend_window_min` | global | `10` | Fenêtre de calcul de la tendance en minutes (1 à 60) |
| `dry_threshold` | global ou entité | `0.1` mm / `10` % | Valeur à partir de laquelle une graduation est considérée comme « sec » (au-dessus → couleur de pluie) |
| `scale_max` | global ou entité | auto | Plafond de l'échelle de couleur ; par défaut : le maximum de la fenêtre, avec un plancher de `0.3` mm (`100` pour les probabilités) |

L'**heure actuelle** est affichée en haut, au-dessus du trait qui marque
« maintenant ». Les autres horaires correspondent à **25 %, 50 % et 75 %** de la
durée couverte par l'anneau. Par exemple, avec `duration_min: 60` à 21:25 :
21:25 en haut, 21:40 à droite, 21:55 en bas et 22:10 à gauche. Les horaires se
recalent automatiquement sur l'horloge à chaque changement de minute.

Quand `show_time_labels` est à `false`, les trois horaires intermédiaires sont
masqués et le libellé **EN COURS** réapparaît en haut.

### Couleurs des traits

La couleur d'une graduation dépend de sa valeur, interpolée entre quatre
paliers : gris `#B0BEC5` (sec) → bleu clair `#90CAF9` (25 %) → bleu `#29B6F6`
(60 %) → bleu foncé `#0D47A1` (100 %). La longueur du trait code aussi
l'intensité : sec ou sans donnée = 45 % de la hauteur de l'anneau, pluie
maximale = 100 %.

L'intensité est normalisée entre `dry_threshold` et `scale_max` :

- en **mm** : seuil `0.1`, échelle sur le maximum de la fenêtre avec un
  plancher de `0.3 mm` — un trait ne reste donc gris que s'il pleut vraiment
  peu ou pas ;
- en **%** : seuil `10`, échelle sur `100`.

Les valeurs particulières : sec ou égal au seuil → gris (opacité `0.4`),
sans donnée → gris très clair (opacité `0.15`), pluie → couleur de l'échelle
(opacité `0.9`). Pour exagérer les faibles pluies, baissez `scale_max`
(ex. `0.5`) ; pour classer plus vite en « sec », montez `dry_threshold`.
Les deux options existent aussi **par entité** (`entities[].dry_threshold`,
`entities[].scale_max`), ce qui permet de mélanger mm et % sur les deux
anneaux. Tout est surchargeable en variables CSS (`--dt-empty`,
`--dt-tick-opacity`, `--dt-tick-dry-opacity`, `--dt-tick-unknown-opacity`).

## Prévisions supportées

### Entités `weather.*` (Météo France, apiMeteoInfo, Met.no…)

Home Assistant ne publie **plus la prévision dans les attributs** d'une entité
`weather.*` (depuis 2024.8) : elle n'est accessible que par le service
`weather.get_forecasts`. La carte l'appelle elle-même, sans rien à configurer :

- série demandée du plus fin au plus grossier : `hourly`, puis `twice_daily`,
  puis `daily` (selon `supported_features` de l'entité) ;
- réponse mise en cache **10 minutes**, puis rafraîchie automatiquement ;
- nouvel essai au bout de **2 minutes** si le service échoue ;
- pendant le premier chargement, la légende affiche
  « Chargement de la prévision… » puis se met à jour toute seule.

`forecast_attribute` posé sur une entité `weather.*` désactive cet appel : la
carte se contente de l'attribut indiqué, comme pour un `sensor`.

### Entités `sensor.*`

La card lit le forecast dans les attributs de l'entité, recherchés du plus fin
au plus grossier : `minutely`, `next_hour`, `hourly_forecast`,
`forecast_hourly`, `precipitation_forecast`, `forecast` (ou un nom imposé avec
`forecast_attribute`).

Les séries dont l'écart médian entre échéances dépasse 3 h (typiquement une
prévision journalière) ne sont pas extrapolées : la carte affiche « Prévision
trop peu détaillée (minute/heure requise) ». `forecast_attribute` permet de
forcer une série précise et désactive cette détection.

Les graduations sans donnée sont affichées en gris très clair (inconnu) et ne
sont pas comptées comme « sec » dans le titre.

Formes acceptées :

- **temps** : `datetime`, `time`, `date`, `timestamp`, `hour` (ISO ou timestamp),
  ou tableau de nombres brut (réparti sur la durée de l'anneau)
- **valeur** : `precipitation`, `rain`, `precipitation_amount`, `value`, `mm`,
  `precipitation_probability`, `probability`, `chance` (sinon toute clé
  contenant `precip` ou `rain`)

Les valeurs en **%** sont détectées automatiquement (seuil 10 %), sinon seuil
0.1 (mm) ; les deux valeurs sont modifiables avec `dry_threshold`.

## Démo locale

Ouvrez `demo.html` dans un navigateur (données simulées, aucune installation
requise) : la card y est affichée avec l'éditeur de configuration et le YAML
généré en direct.

## Versions

La version courante est **1.5.0**. Elle suit le
[versionnage sémantique](https://semver.org/lang/fr/) :

- correctif → `1.0.1`
- nouvelle option ou fonctionnalité → `1.1.0`
- changement incompatible → `2.0.0`

À chaque release :

1. incrémenter `CARD_VERSION` en haut de `content-card-pluie-double.js` ;
2. committer sur `main` ;
3. créer le tag et la release GitHub `vX.Y.Z` :

   ```bash
   git tag v1.5.0
   git push origin main --tags
   gh release create v1.5.0 --title "v1.5.0" --notes "Nouveautés…"
   ```

Le Marketplace et HACS utilisent le **tag de release** comme version installée :
sans nouveau tag, ils continuent de proposer la version précédente, même si
`main` a changé.

Pour vérifier la version chargée dans Home Assistant : console du navigateur
(F12), ou bas du formulaire de configuration de la carte.

## Crédits

- Auteur : [saniho](https://github.com/saniho)
- Inspiré de l'affichage « Pas de précipitations pendant 60 min »
- Données météo : votre intégration Home Assistant (ex. apimeteomarine)
