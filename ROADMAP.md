# Roadmapa: Guess the Meme

**Projekt:** [sephriot/guess-the-meme](https://github.com/sephriot/guess-the-meme)  
**Wersja dokumentu:** 1.1  
**Data:** 3 grudnia 2026 (Europe/Warsaw)  
**Adresat:** Jakub Wójtowicz (product owner) oraz OpenCode (implementacja tanim modelem)  
**Zakres v1:** gra jednoosobowa, hosting na GitHub Pages, bez własnego backendu  
**Poza zakresem v1:** multiplayer (zaplanowany jako v2, bez implementacji teraz)

Ten dokument jest źródłem prawdy dla pierwszych ticketów (po polsku). **UI gry, nazwy memów i copy na przyciskach są po angielsku.** OpenCode powinien realizować **jeden ticket na raz**, nie wychodzić poza listę plików z ticketu i nie commitować kluczy API ani plików mediów z Giphy/Klipy/Know Your Meme.

### Decyzje product ownera (3 grudnia 2026, Europe/Warsaw)

1. **Język:** interfejs i pula memów wyłącznie po angielsku (bez drugiego zestawu PL).
2. **Runda:** maksymalnie **10 sekund** (`ROUND_MS = 10_000`). Zostajemy przy **12 rundach** — przy krótszej rundzie pełna gra (12 × ~10 s plus krótkie reveal) trwa ok. 3 minut, czyli wciąż mieści się w pierwotnych widełkach 10–15 rund i nie nuży.
3. **Treść:** twardy SFW zostaje (bez polityki, tragedii i wizerunków dzieci).
4. **Klucz Giphy:** przekazany przez właściciela. Obsługa opisana w §2.1 — nigdy nie commitujemy go do gita i nigdy nie wypisujemy w logach.

---

## 1. Stan repozytorium (inspekcja, tylko odczyt)

Stan na **3 grudnia 2026, ok. 10:20 Europe/Warsaw** (utworzenie repo: `2026-12-03T09:20:21Z`):

| Pole | Wartość |
|---|---|
| Nazwa | `sephriot/guess-the-meme` (publiczne, nie fork) |
| Branch domyślny | `main` |
| Commity | brak (puste repo, `size: 0`) |
| README, licencja, tematy, opis, homepage | brak |
| Issues / PR / dyskusje | 0, Issues włączone |
| GitHub Pages | `has_pages: false` (nie skonfigurowane) |
| Język / CI / kod | brak |

Wniosek: zaczynamy od zera. Najpierw fundamenty (M0), dopiero potem silnik gry i UI.

---

## 2. Rekomendowany stack techniczny (v1)

Cel: maksymalnie prosty front, który tani model w OpenCode jest w stanie złożyć niezawodnie, i który da się wrzucić na GitHub Pages.

| Warstwa | Wybór | Dlaczego |
|---|---|---|
| Bundler | **Vite + TypeScript (strict)** | Szybki dev server, prosty build statyczny, przewidywalny layout plików |
| UI | **Vanilla TypeScript + zwykły CSS** (bez React/Vue/Svelte) | Mniej boilerplate'u, mniej pułapek hydracji; tani model mniej się gubi |
| Media | Tag `<video muted loop playsinline autoplay>` z rendycją **MP4** z API GIF (nie surowy GIF) | Mniejszy plik, lepsza kontrola odtwarzania; Giphy sam to poleca |
| Wyostrzanie | CSS `filter: blur(...)` sterowany z `requestAnimationFrame` | Proste, działa na jednym filmie, nie wymaga backendu ani przetwarzania klatek |
| Testy | **Vitest** — wyłącznie czysta logika (punktacja, stan rundy, dystraktory) | Tani model może weryfikować acceptance criteria bez przeglądarki |
| Hosting | **GitHub Pages** przez **GitHub Actions** (`actions/deploy-pages`) z branży `main` | Zgodne z założeniem „bez backendu”; Pages włączymy w M0 |
| Config | `import.meta.env.VITE_GIPHY_API_KEY` | Klucz wstrzykiwany przy buildzie (szczegóły w §2.1). W bundlu będzie widoczny — tak działa oficjalny model Giphy (requesty **z przeglądarki**) |

Świadomie **nie** bierzemy Tailwinda, React Query, routera ani CSS-in-JS. Za dużo powierzchni do błędów przy tanim modelu.

### Układ plików (docelowy po M4)

```
/
  README.md
  LICENSE                 # MIT, o ile Jakub nie zdecyduje inaczej
  package.json
  vite.config.ts
  tsconfig.json
  tsconfig.node.json
  index.html
  .gitignore
  .github/workflows/deploy.yml
  public/
    favicon.svg
    powered-by-giphy.png  # oficjalny znak attribution, nie nasze logo
  data/
    memes.json            # ręcznie kuratorowana baza (nazwy, tagi, id mediów)
    memes.schema.json     # opcjonalnie, do walidacji w testach
  src/
    main.ts
    styles.css
    config.ts             # rundy, czas, blur, punktacja — stałe
    types.ts
    game/
      engine.ts           # czysta maszyna stanów, zero DOM
      scoring.ts
      distractors.ts
      rng.ts              # seedowalny RNG (przydatne w testach i później w multi)
    data/
      loadMemes.ts
      giphy.ts            # tylko klient API, bez zapisu mediów na dysk
    ui/
      render.ts
      screens.ts          # start, runda, podsumowanie
      media.ts            # video + blur
  tests/
    scoring.test.ts
    engine.test.ts
    distractors.test.ts
    loadMemes.test.ts
```

`src/game/*` musi zostać wolne od DOM-u. To jest twardy warunek pod v2 (ten sam silnik w trybie sieciowym).

### 2.1 Obsługa klucza Giphy

Klucz jest wymagany do pobierania MP4 w runtime. Giphy wymaga wywołań **z klienta**, więc po `vite build` wartość i tak trafia do JavaScriptu na Pages. Celem nie jest ukrycie klucza przed użytkownikiem strony, tylko **nie wrzucanie go do gita i nie wyciekanie w logach CI**.

| Środowisko | Gdzie jest klucz | Jak się wstrzykuje |
|---|---|---|
| Dev lokalny | plik **`.env.local`** (nigdy w repo) | `VITE_GIPHY_API_KEY=…` — Vite ładuje go automatycznie. `.gitignore` musi zawierać `.env`, `.env.local`, `*.local` |
| GitHub Actions / Pages | **repository secret** o nazwie `VITE_GIPHY_API_KEY` | W workflow deploy: `env: VITE_GIPHY_API_KEY: ${{ secrets.VITE_GIPHY_API_KEY }}` przy kroku `npm run build`. Żadnego `echo` tej zmiennej, żadnego debugowania `env` w logach |
| Kod aplikacji | tylko `import.meta.env.VITE_GIPHY_API_KEY` | Brak fallbacku z hardkodowanym kluczem. Brak klucza = czytelny stan błędu w UI (ticket M3.3), build nadal przechodzi |

Zasady dla OpenCode i ludzi:

- Nie commitujemy `.env*`, nie wklejamy klucza do README, issuek ani komentarzy.
- Nie logujemy wartości klucza ani pełnych URL-i Giphy (często mają `api_key` w query).
- Nie używamy klucza po stronie serwera ani w skryptach, które zapisują media na dysk.


---

## 3. Źródła memów — analiza i rekomendacja

### 3.1 Werdykt (co robimy)

**Nie kopiujemy GIF-ów do repozytorium.**

Zamiast tego trzymamy w repo **ręcznie ułożony JSON** (nazwa mema, aliasy, tagi, opcjonalny link do wpisu na Know Your Meme, **identyfikator GIF-a w Giphy**). W przeglądarce, w trakcie rundy, klient pobiera media **bezpośrednio z Giphy** (rendycja MP4), z wymaganym attribution „Powered by GIPHY”.

Dlaczego tak, a nie „ściągamy paczkę GIF-ów i wrzucamy do gita”:

1. **Prawo i regulaminy.** Niemal wszystkie kultowe memy (klipy z filmów, seriali, teledysków, wizerunki osób) są chronione prawem autorskim. Giphy i Klipy **zabraniają cache'owania, przechowywania i budowania własnej bazy mediów** z ich API. Know Your Meme **zabrania scrapingu** i nie licencjonuje obrazów do redystrybucji. Wrzucenie setek cudzych GIF-ów do publicznego repo to realne ryzyko DMCA i złamanie ToS.
2. **Rozmiar repo.** 80–150 animacji po 1–5 MB to łatwo 200–500 MB. GitHub Pages i wygodny clone tego nie lubią; LFS też nie rozwiązuje licencji.
3. **Bezpieczeństwo treści.** Giphy sam uzasadnia zakaz cache'a tym, że treść może zostać zdjęta. Zawsze świeży URL z API jest bezpieczniejszy.
4. **Zgodność z Giphy.** Oficjalne best practices: requesty API i mediów **wyłącznie z klienta**, bez proxy, bez obcinania parametrów w URL, bez mieszania siatki wyników z innym dostawcą.

Wariant „pobierz GIF-y na etapie builda i wrzuć do artefaktu Pages” jest **równie niedozwolony** co commit plików (to nadal przechowywanie / cache).

### 3.2 Źródła — przegląd

| Źródło | Co daje | Licencja / ToS | Automatyzacja | Werdykt |
|---|---|---|---|---|
| **Giphy API** | Wyszukiwanie i pobranie GIF/MP4 po ID, nazwy/tytuły bywają niechlujne | Darmowe (klucz beta: 100 wywołań/h; produkcja po wniosku). **Zakaz cache/przechowywania/proxy**. Wymagane „Powered by GIPHY”. Klucz w froncie jest **zamierzony** (requesty z przeglądarki) | Łatwa; do gry lepiej **Get GIF by ID** niż live Search (stabilniejszy materiał) | **Główne źródło mediów w runtime** |
| **Tenor API** | Historycznie to samo co Giphy | API **zostało wyłączone 30 czerwca 2026**. Nowe klucze nieprzyjmowane od 13 stycznia 2026. Strona tenor.com działa, ale to nie jest licencja na hołdowanie plików | Nieaktualne | **Nie używamy** |
| **Klipy API** | Następca Tenora (GIF/sticker/meme API). Discord i inni migrują tutaj | ToS z 23 czerwca 2026: attribution, **zakaz cache i budowania własnej bazy**, bez mieszania wyników z innymi dostawcami, bez proxy bez zgody | Łatwa, podobna do Tenora | **Plan B**, gdyby klucz Giphy był problemem. Nie mieszamy obu w jednej rundzie |
| **Know Your Meme** | Najlepszy katalog **nazw** i historii memów | Brak publicznego API. ToS Literally Media: zakaz robotów/scrapingu, zakaz pobierania i publicznego pokazywania ich materiałów poza zwykłym przeglądaniem. Wolno **linkować** do wpisu | Scraping = złamanie ToS | **Tylko ręczny link `kymUrl` w JSON**. Zero scrapera, zero skopiowanego tekstu/obrazów |
| **Imgflip API** (`GET /get_memes`) | Lista ~100 popularnych **szablonów** (głównie statyczne image macros: Drake, Distracted Boyfriend itd.) + URL obrazka | ToS: korzystanie z contentu wymaga zgody właściciela albo podstawy prawnej; hotlink wymaga linkback. Szablony też zwykle są cudzymi kadrami | Łatwa, bez klucza dla top listy | **Inspiracja do listy nazw**, nie źródło plików i nie baza pod GIF-y. Nie commitujemy ich obrazków |
| **Wikimedia Commons** | Pojedyncze GIF-y/obrazy z jasną licencją (CC0, CC BY, CC BY-SA, PD) | Redystrybucja legalna **przy zachowaniu licencji i atrybucji**. Mało kultowych, „zgadywalnych” GIF-ów memicznych | API łatwe, ale jakość puli pod grę słaba | **Mały zestaw fallback / testy / tryb offline** (kilka plików, z atrybucją w JSON) |
| **Library of Congress / dataset Meme Generator** | ~57k metadanych image macros (nazwa bazowa + URL archiwum) | Metadane do badań; **obrazy nie są wolne do dowolnego użytku** — LoC wprost każe sprawdzać prawa | Średnia | **Nie wrzucamy obrazów**. Lista nazw może posłużyć jako inspiracja, nie jako import 1:1 |
| **Hugging Face / Kaggle / luźne datasety** (`not-lain/meme-dataset`, ReactionGIF, skrypty z Reddita itd.) | Obrazy + czasem nazwy | Często **brak licencji** albo licencja dotyczy zbioru, nie praw do samych memów. Wiele to zrzuty z Reddita/KYM | Łatwe do pobrania, ryzykowne prawnie | **Nie commitujemy**. Można ręcznie podejrzeć nazwy przy kuracji |
| **Reddit** | Świeże memy, czasem GIF | ToS i API mocno ograniczają masowe pobieranie i redystrybucję. GIF-y i tak często pochodzą z Giphy | Kruche, przeciw ToS przy masowym zrzucie | **Nie jako źródło plików** |

### 3.3 Rekomendowany proces kuracji (człowiek + mały skrypt, nie OpenCode „na ślepo”)

1. Ręcznie spisać **80–120** powszechnie rozpoznawalnych memów (v1: głównie międzynarodowe klasyki + — jeśli Jakub potwierdzi — osobna pula PL). Na start w repo wystarczy **20** seedów (ticket M1).
2. Dla każdego wpisu dobrać **jeden konkretny Giphy ID** (ręcznie w dashboardzie/wyszukiwarce Giphy), nie zostawiać luźnego zapytania typowego „search na żywo” jako jedynego źródła — Search bywa niestabilny i może zwrócić zły klip.
3. Uzupełnić `tags`, `aliases` (np. „This Is Fine” / „Dog in a Burning House”) oraz opcjonalnie `kymUrl`.
4. Trzymać wyłącznie treść **SFW**, bez nagości, mowy nienawiści i memów opartych na tragediach; w JSON pole `sfw: true` jako twardy filtr loadera.
5. (Opcjonalnie) 3–5 plików z Wikimedia Commons w `public/fallback/` wyłącznie na wypadek braku klucza API w dev i na testy CI — z polami licencji i atrybucji.

Skrypt pomocniczy (poza aplikacją, uruchamiany lokalnie przez człowieka) może **podpowiadać** Giphy ID po nazwie, ale wynik i tak musi przejść ręczny przegląd. Skrypt nie zapisuje plików mediów.

### 3.4 Dystraktory (błędne odpowiedzi)

Nie losujemy z całego słownika języka. Pula odpowiedzi to **wyłącznie nazwy z naszej bazy**.

Algorytm (prosty, testowalny):

1. Weź tagi poprawnego mema (`reaction`, `animal`, `tv`, `format`, `polish`, …).
2. Kandydaci: inne memy współdzielące **co najmniej jeden tag**, wyklucz aliasy i bardzo podobne nazwy poprawnej odpowiedzi (normalizacja: lowercase, bez znaków interpunkcyjnych).
3. Jeśli brakuje kandydatów, dobierz z tej samej `difficulty`, potem dowolne pozostałe.
4. Wymieszaj 1 poprawna + 3 błędne (Fisher–Yates, z RNG przekazanym z silnika).
5. Dla trudniejszych przypadków można ręcznie dodać tablicę `decoys: string[]` (id memów mylących, np. „Distracted Boyfriend” vs „Right Girlfriend”).

Dzięki temu tani model nie musi zgadywać semantyki memów.

---

## 4. Format bazy memów

`data/memes.json`:

```json
{
  "version": 1,
  "memes": [
    {
      "id": "this-is-fine",
      "name": "This Is Fine",
      "aliases": ["Dog in a Burning House", "This is Fine Dog"],
      "tags": ["reaction", "comic", "fire"],
      "difficulty": "easy",
      "sfw": true,
      "media": {
        "provider": "giphy",
        "giphyId": "TO_BE_FILLED"
      },
      "kymUrl": "https://knowyourmeme.com/memes/this-is-fine",
      "decoys": ["elmo-fire", "everything-is-fine"]
    }
  ]
}
```

Zasady:

- `id` — stabilny kebab-case, nigdy nie zmieniamy po starcie (v2 będzie go wysyłać przez sieć).
- `name` — tekst na przycisku.
- `difficulty`: `easy` | `medium` | `hard`.
- `media.provider`: w v1 tylko `"giphy"` albo `"local"` (fallback Wikimedia).
- Brak URL-i mediów Giphy w JSON (przedawniają się; ToS mówi, żeby nie cache'ować URL-i). Zawsze resolve przez API.
- Loader odrzuca wpisy bez `sfw: true`, bez `name` albo bez poprawnego `media`.

---

## 5. Propozycja punktacji i przebiegu rundy

Stałe w `src/config.ts` (łatwo zmienić po playteście):

- `ROUNDS_PER_GAME = 12`
- `ROUND_MS = 10_000` (decyzja PO: max 10 s na rundę)
- `BLUR_START_PX = 40`
- `BLUR_END_PX = 0`
- `MAX_ROUND_SCORE = 1000`

Wyostrzanie liniowe w czasie: `blur(t) = BLUR_START_PX * (1 - t / ROUND_MS)`.

Punktacja za poprawną odpowiedź w chwili `t` (0 = start rundy):

```
score = round( MAX_ROUND_SCORE * (1 - t / ROUND_MS)^1.25 )
```

Wykładnik 1,25 lekko premiuje szybkie typowanie, ale nie zeruje rundy tuż przed końcem. Przykład przy **10 s** i max 1000:

- 0,0 s → 1000
- 2,5 s → 698
- 5,0 s → 420
- 7,5 s → 177
- 9,0 s → 56
- timeout (10 s) albo zła odpowiedź → **0** (jedna szansa, jak w Milionerach)
- po odpowiedzi albo timeoutcie: stop timera, blur zjeżdża do 0, pokazujemy poprawną nazwę, potem przycisk **Next** (copy UI po angielsku)

Bonus serii (prosty): po 3 poprawnych z rzędu `score *= 1.1` (zaokrąglenie w górę), komunikat „seria!”. Seria pęka po błędzie lub timeoutcie.

Ekran końcowy: suma, liczba trafień, najlepszy wynik rundy, rekord w `localStorage` (`gtm:highscore:v1`). Przycisk **Play again**.

Losowanie 12 unikalnych memów z puli na początku gry (jeśli baza < 12, powtarzamy dopiero po wyczerpaniu — w v1 dążymy do ≥ 20 seedów, potem ≥ 80).

---

## 6. Kamienie milowe i tickety dla OpenCode

Konwencja ticketu: mały, samodzielny, z listą plików i mierzalnymi kryteriami. Model ma nie refaktorować sąsiednich modułów „przy okazji”. Po każdym tickecie: `npm test` zielone i `npm run build` przechodzi.

### M0 — Fundamenty pustego repo

Cel: da się sklonować, odpalić puste Vite i opublikować „Hello” na Pages.

#### Ticket M0.1 — Licencja i README

- **Pliki:** `LICENSE`, `README.md`, `.gitignore`
- **Zakres:** MIT (jeśli jeszcze nie ma). **Rozszerz istniejący** `README.md` (już jest po angielsku — nie nadpisuj go od zera i nie kasuj `AGENTS.md` ani `ROADMAP.md`). Uzupełnij skrypty po scaffoldzie: jak uruchomić, że UI jest po angielsku, że media idą z Giphy i nie commitujemy GIF-ów, jak ustawić `.env.local`.
- **Akceptacja:** repo nie jest już „gołe”; `.gitignore` typowy dla Node (m.in. `node_modules`, `dist`, `.env`, `*.local`).
- **Poza zakresem:** kod aplikacji, GitHub Actions.

#### Ticket M0.2 — Scaffold Vite + TypeScript

- **Pliki:** `package.json`, `vite.config.ts` (`base: '/guess-the-meme/'` — nazwa repo pod project Pages), `tsconfig*.json`, `index.html`, `src/main.ts`, `src/styles.css`
- **Skrypty:** `dev`, `build`, `preview`, `test`
- **Akceptacja:** `npm install && npm run dev` pokazuje stronę „Guess the Meme — wkrótce”; `npm run build` produkuje `dist/`. TypeScript `strict: true`.
- **Poza zakresem:** logika gry, deploy.

#### Ticket M0.3 — Testy i deploy na GitHub Pages

- **Pliki:** `vitest.config.ts` (albo blok w Vite), `tests/smoke.test.ts`, `.github/workflows/deploy.yml`
- **Zakres:** jeden trywialny test, żeby pipeline miał `npm test`; workflow: `pull_request` → install, test, build; `push` na `main` → deploy do GitHub Pages. Żadnych sekretów jeszcze nie jest wymaganych do zielonego builda (klucz Giphy dojdzie później; bez niego strona i tak musi się budować).
- **Akceptacja:** workflow opisany w README; w instrukcji dla Jakuba: Settings → Pages → Source: GitHub Actions. `has_pages` dziś jest `false` — to włączamy ręcznie / przy pierwszym udanym deployu.
- **Zakres dodatkowy (workflow):** przy `npm run build` w deploy ustaw `env.VITE_GIPHY_API_KEY: ${{ secrets.VITE_GIPHY_API_KEY }}`. Nie echo-wać sekretu. Secret repozytorium o tej nazwie jest zakładany osobno (nie w kodzie). Build bez sekretu (np. PR z forka) ma nadal przechodzić.
- **Poza zakresem:** domena custom.

### M1 — Dane i czysta logika (jeszcze bez UI rundy)

#### Ticket M1.1 — Typy i `memes.json` (20 seedów)

- **Pliki:** `src/types.ts`, `data/memes.json`, `tests/fixtures/memes.sample.json` jeśli potrzeba
- **Zakres:** typ `Meme` zgodny z §4; 20 SFW, rozpoznawalnych memów z wypełnionymi `name`, `aliases`, `tags`, `difficulty`. Pole `media.giphyId` może być `"TODO"` tylko jeśli ticket M3 jeszcze nie wszedł — lepiej od razu wpisać prawdziwe ID, jeśli kuracja zdąży. Bez skrapowania KYM.
- **Akceptacja:** JSON parsuje się; wszystkie `id` unikalne; wszystkie `sfw: true`; co najmniej 4 różne tagi w puli (żeby dystraktory miały z czego wybierać).
- **Poza zakresem:** ładowanie w runtime, API.

#### Ticket M1.2 — Loader bazy

- **Pliki:** `src/data/loadMemes.ts`, `tests/loadMemes.test.ts`
- **Zakres:** import JSON, walidacja ręczna (bez ciężkiego Zoda, chyba że już jest w zależnościach — **nie dodajemy**), odrzucanie dziwnych wpisów, funkcja `getMemeById`.
- **Akceptacja:** testy: happy path, duplikat `id` rzuca, wpis bez nazwy jest pomijany z ostrzeżeniem, niesfw odrzucony.

#### Ticket M1.3 — Dystraktory

- **Pliki:** `src/game/rng.ts`, `src/game/distractors.ts`, `tests/distractors.test.ts`
- **Zakres:** algorytm z §3.4; `pickOptions(correct, allMemes, rng) → [Meme, Meme, Meme, Meme]` (1 poprawny + 3 inne, pozycja poprawnej losowa).
- **Akceptacja:** testy ze stałym seedem są deterministyczne; nigdy nie ma duplikatu nazwy/aliasu; przy puli 4 memów zwraca wszystkie 4; przy puli < 4 rzuca czytelnym błędem.

#### Ticket M1.4 — Punktacja i maszyna stanów

- **Pliki:** `src/config.ts`, `src/game/scoring.ts`, `src/game/engine.ts`, `tests/scoring.test.ts`, `tests/engine.test.ts`
- **Zakres:** funkcje czyste: `scoreForTime(tMs)`, `blurForTime(tMs)`, `applyStreakBonus`. Silnik: stany `idle | playing | reveal | finished`; komendy `startGame(memes)`, `tick(nowMs)`, `answer(optionId)`, `nextRound`. Po `startGame` wybiera `ROUNDS_PER_GAME` unikalnych memów i dla każdej rundy liczy opcje z dystraktorów. Zegar na podstawie przekazanego `nowMs` (bez `Date.now()` w środku logiki — łatwe testy i later sync w v2).
- **Akceptacja:** testy pokrywają: max punktów przy t=0, 0 po timeout i po błędnej odpowiedzi, blokada drugiej odpowiedzi w tej samej rundzie, przejście do `finished` po N rundach, suma się zgadza, seria ×1.1 po 3 trafieniach.
- **Poza zakresem:** DOM, Giphy.

### M2 — Ekrany jednoosobowe (z placeholderem mediów)

#### Ticket M2.1 — Szkielet UI i nawigacja ekranów

- **Pliki:** `src/ui/screens.ts`, `src/ui/render.ts`, `src/styles.css`, `src/main.ts`
- **Zakres:** trzy ekrany po angielsku: Start (tytuł **Guess the Meme**, krótka zasada, przycisk **Play**), Round (placeholdery), End (wynik, **Play again**). Stan UI subskrybuje silnik. Estetyka: ciemne tło, duży obszar na meme, 2×2 czytelne przyciski, bez frameworka.
- **Akceptacja:** klik **Play** wchodzi w rundę; po ręcznym wywołaniu końca gry widać sumę; **Play again** resetuje silnik. Cały widoczny copy jest po angielsku. Działa na szerokości 360 px i 1200 px.
- **Poza zakresem:** prawdziwe wideo, blur, Giphy.

#### Ticket M2.2 — Runda: 4 odpowiedzi, timer, wynik częściowy

- **Pliki:** te same UI + CSS
- **Zakres:** podpiąć `tick` (rAF w `main.ts`, nie w `engine.ts`); pasek czasu (10 s); 4 przyciski z `name`; po odpowiedzi/timeoutcie stan `reveal` (podświetlenie dobrej/złej, zdobyte punkty, przycisk **Next**). Rekord w `localStorage` na ekranie końca.
- **Akceptacja:** można rozegrać pełne 12 rund na placeholderze; zła odpowiedź daje 0 i blokuje resztę przycisków; odświeżenie strony nie psuje startu nowej gry; klawisze 1–4 wybierają opcje.
- **Poza zakresem:** media API.

### M3 — Media i wyostrzanie

#### Ticket M3.1 — Klient Giphy

- **Pliki:** `src/data/giphy.ts`, `tests/giphy.test.ts` (mock `fetch`)
- **Zakres:** `fetchGifMp4Url(giphyId, apiKey)` → URL rendycji `mp4` (preferuj `images.fixed_height.mp4` albo `downsized_small`, zgodnie z docs). Nie zapisywać odpowiedzi w `localStorage`. Nie mutować query stringa URL-i. Obsługa 401/429/brak ID: rzuca typowany błąd.
- **Akceptacja:** testy z mockiem; brak klucza zwraca czytelny błąd (UI pokaże to w M3.3). Żadnego zapisu plików.

#### Ticket M3.2 — Player + animacja blur

- **Pliki:** `src/ui/media.ts`, `src/styles.css`
- **Zakres:** `<video>` z `blur` sterowanym przez `blurForTime`. Timer rundy startuje dopiero po `loadeddata` (albo po 3 s fallbacku, żeby nie wisieć w nieskończoność). Na `reveal` blur = 0. `preload` następnej rundy może poczekać na M4.
- **Akceptacja:** na dev z kluczem w `.env.local` widać wyostrzający się klip; bez możliwości „zatrzymaj film, żeby było łatwiej” nie trzeba (ruch jest częścią tropu). Reduced-motion: skrócić rundę / mniejszy zakres bluru (`prefers-reduced-motion`).

#### Ticket M3.3 — Attribution, błędy, klucz, fallback

- **Pliki:** `public/powered-by-giphy.png` (oficjalny asset Giphy), UI rundy, `README.md`
- **Zakres:** widoczne „Powered by GIPHY” na ekranie rundy. Brak klucza albo błąd sieci: karta z komunikatem i możliwością przejścia dalej (0 pkt) albo użycia `media.provider === "local"` jeśli wpis ma fallback. README: jak zdobyć klucz na [developers.giphy.com](https://developers.giphy.com/), wpis `VITE_GIPHY_API_KEY` w `.env.local` oraz w GitHub Actions **variable/secret** (świadomie publiczny po buildzie). Nie commitujemy `.env.local`.
- **Akceptacja:** gra nie crashuje bez klucza; attribution jest; README nie obiecuje, że klucz zostaje tajny.

### M4 — Jakość v1 (grawalny produkt)

#### Ticket M4.1 — Preload, stany ładowania, drobne UX

- **Pliki:** UI + `giphy.ts`
- **Zakres:** prefetch MP4 następnej rundy w tle; skeleton/spinner; blokada podwójnego kliknięcia „Dalej”; focus states; kontrast przycisków; favicon.
- **Akceptacja:** checklist ręczny w PR: start → 12 rund → koniec na desktopie i wąskim viewportcie, bez błędów w konsoli w happy path.

#### Ticket M4.2 — Rozszerzenie bazy do ≥ 80 wpisów

- **Pliki:** `data/memes.json`
- **Zakres:** ręczna kuracja **angielskich** nazw memów (to ticket raczej dla człowieka / PM + model jako pomocnik ID, nie „zescrapuj KYM”). Każdy wpis ma prawdziwy `giphyId` sprawdzony odtworzeniem. Równowaga tagów i trudności. Tylko SFW.
- **Akceptacja:** loader akceptuje całość; można zagrać 12 rund bez powtórki; lista ID w PR do pobieżnego review.

#### Ticket M4.3 — README końcowe i polityka treści

- **Pliki:** `README.md`, krótki `CONTENT.md`
- **Zakres:** jak dodać mema (krok po kroku), zasada SFW, „nie commituj mediów z API”, jak działa Pages, znane ograniczenia (wymagany internet + klucz, memy mogą zniknąć z Giphy).
- **Akceptacja:** nowa osoba z kluczem Giphy odpala grę wyłącznie na podstawie README.

**Definition of Done v1:** publiczny URL GitHub Pages, **12 rund po 10 s**, 4 odpowiedzi, wyostrzany klip, punktacja zależna od czasu (§5), UI po angielsku, ekran końca, rekord lokalny, attribution Giphy, baza ≥ 80 SFW, testy logiki zielone.

---

## 7. v2 — Multiplayer (nie implementujemy teraz)

### 7.1 Czy da się to zrobić „na samym GitHub Pages”?

**Częściowo tak, ale nie magicznie.** Pages serwuje tylko statyczne pliki. Do wspólnej sesji potrzebny jest albo **P2P (WebRTC)** z lekkim signalingiem, albo **zewnętrzny serwis realtime**. Własnego ciężkiego backendu nadal nie trzeba.

Wymagania z opisu produktu: identyfikator pokoju, kilku graczy w jednej sesji, kto pierwszy zgadnie — ten wygrywa rundę, na końcu porównanie wyników.

### 7.2 Opcje

| Podejście | Jak działa | Zalety | Wady | Pasuje do Pages? |
|---|---|---|---|---|
| **Trystero (WebRTC P2P)** | Pokój po nazwie/kodzie, signaling przez publiczne relaye (np. Nostr) albo Firebase/Supabase; stan i RPC między przeglądarkami. Plugin ról: **host jest sędzią** | Najbliżej „bez backendu”; ten sam deploy Pages; pokój + host authority + late joiners | NAT/firewall (czasem potrzebny TURN); gdy host padnie, sesja cierpi; oszustwo da się ograniczyć (sędzia-host), ale nie jak na serwerze; publiczne relaye to zależność | **Tak — rekomendacja v2.0** |
| **PeerJS** | Połączenia po peer ID | Prostsze 1:1 | Słabszy model pokoju/stanu niż Trystero; ich cloud broker to extra zależność | Możliwe, ale gorsze niż Trystero |
| **Firebase / Supabase Realtime** | Kod pokoju w RTDB/postgres, serwer jest sędzią | Stabilniejsze „first wins”, obecność graczy, mniej bólu NAT | To już backend-jako-usługa (konto, limity free, polityka danych); trochę więcej roboty | Tak (front nadal na Pages) |
| **Cloudflare Durable Objects / PartyKit** | Pokój = DO, autorytatywny stan | Najczystszy model sędziego, dobrze skaluje pokoje | To jest backend (Workers); wykracza poza „tylko Pages”, choć jest tani i elegancki | Front na Pages, logika pokoju na CF |

### 7.3 Rekomendacja

1. **Architektura v1 już teraz:** czysty `engine.ts` + zegar na wstrzykiwanym `nowMs` + stabilne `id` memów. To jest jedyna decyzja, którą trzeba podjąć dzisiaj.
2. **v2.0 (pierwsza wersja multi):** **Trystero** na tym samym GitHub Pages. Host tworzy 4–6 znakowy kod pokoju. Host uruchamia tę samą maszynę stanów co w single-player i rozsyła: id mema rundy, cztery id opcji, `startAt`, `roundMs`. Klienci renderują identyczny blur względem `startAt` (zegar wall-clock; ewentualna korekta offsetu NTP-lite na starcie). Pierwsza **zaakceptowana przez hosta** poprawna odpowiedź wygrywa rundę (pozostali dostają 0 albo pocieszenie — do decyzji w ticketach v2). Na końcu tablica wyników. Hasło pokoju opcjonalne.
3. **v2.1 (gdy P2P okaże się niestabilne albo pojawią się większe pokoje):** przenieść sędziego do **Supabase lub Cloudflare Durable Object**, nie ruszając UI. Dlatego silnik ma zostać czysty.

Czego nie robić: nie mieszać Giphy Search między dostawcami; nie budować własnego Node na Pages; nie trzymać odpowiedzi w niezaufanym shared-state, który każdy peer może nadpisać (w Trystero używać ról / host-only writes).

Szacunkowy rozkład ticketów v2 (na później): lobby + kod pokoju; sync stanu rundy; lock „first correct”; disconnect/reconnect hosta; tablica wyników; playtest 4 graczy w różnych sieciach.

---

## 8. Decyzje product ownera (domknięte 3 grudnia 2026)

| Temat | Decyzja |
|---|---|
| Język UI i pula memów | Wyłącznie **angielski** |
| Klucz Giphy | Przekazany. Trafia do secretu Actions `VITE_GIPHY_API_KEY` oraz lokalnie do `.env.local` (§2.1). Po buildzie jest widoczny w JS — to zamierzone |
| Treść | Twardy **SFW** (bez polityki, tragedii, wizerunków dzieci) |
| Tempo gry | **12 rund**, każda max **10 s**; wzór punktacji bez zmian, przeliczony dla 10 s (zob. §5) |

Nie ma otwartych pytań blokujących start M0. Gdyby klucz Giphy dostał limit albo aplikacja została odrzucona, plan B to Klipy (ten sam model integracji, inny dostawca).

---

## 9. Jak pracować z OpenCode

- Jeden ticket naraz, w kolejności M0 → M4.
- Nie dodawać frameworka, backendu ani zależności „na wszelki wypadek”.
- Nie scrapować Know Your Meme, Reddita, Imgflipa; nie committować GIF-ów z API.
- Nie pushe'ować sekretów. `.env.local` zostaje lokalnie.
- Każdy PR: `npm test` i `npm run build`.
- Gdy ticket wymaga kuracji treści (M1.1, M4.2), model ma **nie zmyślać** Giphy ID — puste `TODO` jest lepsze niż zły klip.

Roadmapa, README i `AGENTS.md` lądują w repo razem z issue'ami M0–M4. OpenCode startuje od M0.1 (nie kasując tych plików). Po pierwszym udanym workflow Jakub musi w Settings → Pages ustawić Source: **GitHub Actions**.
