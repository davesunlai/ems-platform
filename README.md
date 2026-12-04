## v1.15.4 — Surový záznam registrů měniče v rychlém okně (diagnostika pro servis Solisu). Když rychlé okno modulu Solis obsahuje značku `raw` (např. `fast_window = "06:15-07:10,raw"`), agent v něm navíc při každém průchodu (zhruba každé 1,5–2 s) přečte registry 33000–33299 (jen čtecí funkce 04) a připíše řádek do `/data/raw_<zařízení>_<RRRRMMDD>.csv` na EMSBOXu (středník, čas SEČ, jeden sloupec na registr). Box při tom běží dál: běžné čtení, řízení, BMS, wallbox i ochrana pokračují, jen sekundové čtení v okně zpomalí zhruba na 1,5–2 s. Blok, který měnič dvakrát odmítne, se dál nečte. Starší agent značku `raw` ignoruje. Účel: najít registr napětí záložního výstupu (33153–33158 jím na S6-EH3P50K-H nejsou) a dát servisu úplný průběh ranního vypnutí. `.gitignore`: `*.csv`, aby se exporty v `/opt/ems` neposílaly do repozitáře. **Vyžaduje aktualizaci EMSBOXu.**

## v1.15.3 — Úvodní stránka: všechno sbalené, rozbalené si pamatuje účet. Každá oblast lokality má výraznou lištu „Rozbalit / Sbalit“: Schéma toku energie (je-li připnuté), Právě teď, Souhrn lokality, Články baterie, Predikce, Teploty, každé zařízení zvlášť a Vyúčtování; uvnitř zařízení dál skupiny boxíků. Výchozí stav je vše sbaleno. Co si uživatel rozbalí, se ukládá k jeho účtu (`ui_prefs.dash_open`), takže platí na všech jeho zařízeních a prohlížečích — nahrazuje ukládání do prohlížeče z 1.15.2. Sbalená oblast se nevykresluje a nenačítá data, úvodní stránka je tím rychlejší. Bannery řízení a testů zůstávají vidět vždy. Rozhraní „Panel měniče (LCD)“ beze změny. Jen web, EMSBOX není potřeba aktualizovat.

## v1.15.2 — Trvalé přihlášení, sbalovací skupiny na dashboardu, oprava dvojích událostí. **Přihlášení** drží, dokud se uživatel neodhlásí: token platí 400 dní (`EMS_TOKEN_DAYS`, dřív 12 hodin) a web si ho sám obnovuje při otevření a pak po 12 hodinách (`POST /api/auth/renew`), takže vyprší jen zařízení, které se přes rok nepřipojilo. Aby šly dlouhé tokeny zneplatnit, ověřuje se při každém požadavku stav účtu (cache 20 s): vypnutý nebo smazaný účet je odhlášen hned, změna role platí bez nového přihlášení, změna hesla odhlásí všechna ostatní zařízení (to, na kterém se heslo měnilo, zůstává) a na stránce Změna hesla je nové tlačítko „Odhlásit všechna zařízení“ (`users.tokens_valid_from`). **Dashboard:** skupiny boxíků s hodnotami jsou výchozí sbalené a každá má výrazné tlačítko s názvem, počtem hodnot a „Rozbalit / Sbalit“; nad skupinami „rozbalit vše / sbalit vše“. Co si uživatel rozbalí, pamatuje si prohlížeč zvlášť pro každé zařízení. Grafy a ostatní prvky beze změny. **Oprava:** detektory událostí (řízené vypnutí měniče, vybavení síťové ochrany) si zpracované úseky pamatovaly jen v paměti, takže každý restart kolektoru zapsal tutéž událost znovu (1. 12. tři události z jednoho vypnutí) — nově tabulka `event_dedupe`. Text události o řízeném vypnutí už netvrdí, že povel přichází zvenčí. Jen server a web, EMSBOX není potřeba aktualizovat.

## v1.15.1 — 🛡 Detail ochrany bez vnitřního posuvníku. Okno se vykresluje nad celou stránkou (portál do těla dokumentu) a roste podle obsahu: dlouhá historie už neroluje uvnitř rámečku, roluje se celá stránka. Otevře se v místě, kde uživatel právě je; hlavička tabulky historie zůstává při rolování nahoře. Jen web, box není potřeba aktualizovat.

## v1.15.0 — 🛡 Síťová ochrana UF300: úprava nastavení a seřízení hodin, jen se zvláštním právem. Nové právo **„Měnit nastavení síťové ochrany“** (`gridprot_write`) nemá automaticky žádná role, ani admin; přiděluje ho správce v Uživatelích → Zvláštní práva a platí hned. S ním se v Detailu ochrany na záložce Nastavení objeví „✎ Upravit nastavení“ (meze a časy vybavení všech devíti stupňů, čas znovupřipojení) a „🕒 Seřídit hodiny“. Pojistky: zapisuje se jen rozdíl proti naposledy načtenému stavu (ostatní registry zůstávají bajt po bajtu stejné — kalibrace, výrobní číslo, režim fází), povolené rozsahy jsou užší než rozsah přístroje a hlídá se pořadí stupňů (U<< ≤ U<, U> ≤ U>> ≤ U>>>, f<< ≤ f<, f> ≤ f>>), před zápisem přehled „bylo → bude“ a opsání slova ZAPSAT, box před zápisem ověří, že se nastavení od načtení nezměnilo, po zápisu ho vyčte zpět a porovná. Každý zápis jde do auditu, do provozních událostí a oznámení (kdo, co, výsledek) a po něm se detail sám znovu načte. V seznamu zápisů je u každé změny „↶ vrátit stav před“. „🧪 Zkouška zápisu beze změny“ zapíše do ochrany přesně to, co v ní je — ověří cestu zápisu bez změny nastavení. Zápis používá stejné dva bloky (registry 0–7 a 8–23, funkce 10) jako program výrobce; kalibrace, firmware a ruční ovládání relé v TERA nejsou. Oprava: identifikace přístroje (funkce 11) se nečetla — odpověď nemá standardní délkový bajt.

## v1.14.2 — 🛡 Detail síťové ochrany UF300: stav, historie a nastavení přímo v TERA. Na dashboardu má panel ochrany tlačítko „🛡 Detail ochrany“ se třemi záložkami. **Stav**: devět stupňů (U<, U<<, U>, U>>, U>>>, f<, f<<, f>, f>>) s mezí a časem vybavení, živě po 5 s, a slovní verdikt (v pořádku / vybavila / čeká na připojení s odpočtem). **Historie**: všech až 480 událostí z paměti ochrany (odpojení, připojení, start, stop, zásahy do nastavení) s časem, frekvencí a napětím, filtr na odpojení/připojení, export CSV; když se hodiny ochrany rozcházejí o víc než 90 s, přibude sloupec s přepočteným skutečným časem. **Nastavení** (jen ke čtení): meze a časy všech stupňů, čas znovupřipojení, jedno/třífázový provoz, identifikace přístroje, hodiny ochrany a jejich odchylka. Načtení spouští tlačítko „Načíst z ochrany“ — povel `gridprot_read` vykoná EMSBOX (asi půl minuty, jen čtecí funkce 03 a 11), výsledek zůstává uložený. Dekódování je odvozeno z programu výrobce a ověřeno proti továrním hodnotám z návodu (161 V/2,7 s, 104 V/0,2 s, 265 V/5 s, 276 V/0,1 s, 47,5 a 51,5 Hz/0,1 s, 1200 s). Agent: zařízení s `poll_s` < 30 se nově opravdu čtou častěji (ochrana po 10 s) — dosud se interval zařízení ignoroval a vše běželo v třicetisekundovém cyklu. API `/api/gridprot/{modul}` a `/refresh`.

## v1.14.1 — 🛡 UF300: mapa podle obslužného programu výrobce. Z programu UF300.exe 1.14 a návodu v9 je teď význam všech hodnot jistý: registr 4 není stav, ale čas do znovupřipojení (×0,05 s), registr 9 je vnitřní teplota, registr 8 naplnění desetiminutového okna. Skutečný stav ochrany nesou stavové bity (funkce 01, jen čtení) — adaptér je nově čte a ukládá jako „vybavené stupně“ (bitová maska U<, U<<, U>>, U>>>, f<, f<<, f>, U> desetiminutový průměr, f>>; 0 = bez poruchy) a „stupně mimo mez“. Provozní událost při vybavení nově jmenuje konkrétní stupeň. Veličiny „registr 8/9“ z 1.14.0 nahrazeny teplotou a časem do připojení. Adaptér dál jen čte; zápisové funkce (ruční relé, parametry, firmware) nepoužívá.

## v1.14.0 — 🛡 Síťová ochrana Esit UF300 jako čtecí modul. Nový adaptér `esit_uf300` (USB kabel z ochrany do EMSBOXu, převodník CH340, Modbus RTU 115200 Bd 8N1, adresa 1): čte napětí tří fází na desetiny voltu, frekvenci, průměry napětí (stupeň U>) a stavový registr, à 10 s. **Jen čtení** — používá výhradně funkci 04, nastavení ochrany nečte ani nemění. Mapa registrů není z dokumentace výrobce, byla nalezena průchodem 1. 12. 2026 na pilotu; význam stavového registru (0 = bez poruchy) a registrů 8 a 9 zbývá ověřit podle návodu, proto se ukládají syrové. Stav a neurčené registry se ukládají jen při změně, průměry 1× za minutu. Změna stavu ochrany vytvoří provozní událost s napětím a frekvencí v tu chvíli („⚠ Síťová ochrana UF300: stav 0 → N“, „✅ … zpět bez poruchy“). Web: model „Esit UF300“ ve formuláři modulu (typ Senzor; po výběru se sám nastaví Modbus RTU a 115200 Bd), skupina veličin „🛡 Síťová ochrana (UF300)“. Po nasazení na frantě je nutné aktualizovat i EMSBOX (`emsbox-update`), adaptér běží v agentovi.

## v1.13.14 — řazení boxů podle napětí se pamatuje u uživatele

- Zapnuté / vypnuté řazení boxů podle napětí se ukládá do předvoleb přihlášeného uživatele (`ui_prefs.bms_sort_by_voltage`)
  a platí na všech jeho zařízeních. Kratší záhlaví posledního sloupce, nulový rozdíl lícuje s ostatními. Jen web.

## v1.13.13 — tabulka článků: rozdíly mezi boxy hned u napětí boxu

- Rozdíly „k vyššímu / k prvnímu“ nejsou samostatný sloupec na okraji, ale stojí těsně za napětím boxu ve stejné buňce,
  zarovnané pod sebou. Jen web.

## v1.13.12 — tabulka článků: rozdíly mezi boxy v pořadí

- Úplně vpravo sloupec „Δ k vyššímu / k prvnímu (V)“: o kolik V je box pod boxem o místo výš v pořadí podle napětí a o kolik
  pod boxem s nejvyšším napětím (záporné hodnoty, na mV). Počítá se podle pořadí napětí i bez zapnutého řazení. Jen web.

## v1.13.11 — tabulka článků: číslo boxu u napětí modulu

- Poslední sloupec: barevný štítek s číslem boxu, napětí modulu na mV a proužek polohy mezi nejnižším a nejvyšším boxem
  (oranžová nad mediánem boxů, modrá pod). Jen web.

## v1.13.10 — tabulka článků: živé řazení boxů podle napětí

- Články přes celou obrazovku: výrazné tlačítko „⇅ Seřadit boxy podle celkového napětí“. Řádky tabulky napětí i teplot se
  průběžně řadí podle součtu napětí článků modulu (nejvyšší nahoře), u čísla boxu je pořadí a vedle tlačítka rozdíl mezi
  nejvyšším a nejnižším boxem v mV. Druhým klikem zpět na pořadí 1, 2, 3… Jen web.

## v1.13.9 — tabulka článků: napětí modulu na mV

- Poslední sloupec tabulky napětí ukazuje napětí modulu na tři desetinná místa (např. 51,548 → 51.548 V) jako součet napětí
  jeho článků; BMS sám hlásí napětí modulu jen po 10 mV (je v bublině). Jen web.

## v1.13.8 — balancování (body podle SoC): vybíjení bez časového limitu

- Vybíjení v cyklu trvá tak dlouho, dokud nejvyšší článek neklesne na (strop bodu − „vybít pod strop o V“). Pojistka
  „nejdelší vybíjení“ z 1.13.7 zrušena. Zůstává: SoC ≤ 10 % vybíjení ukončí, meze článku 2,80–3,65 V a nejdelší běh celého
  balancování.

## v1.13.7 — balancování (body podle SoC): vybíjení podle napětí místo doby

- U bodu se místo „poměru doby vybíjení“ zadává **o kolik V pod strop bodu** má nejvyšší článek při vybíjení klesnout
  (výchozí 0,02 V; 0 = nevybíjet). Vybíjí se `poměr vybíjecího výkonu` × poslední nabíjecí výkon, dokud nejvyšší článek
  neklesne na (strop − hodnota), pak se zase nabíjí ke stropu. Pojistka „nejdelší vybíjení“ (výchozí 10 min).
- Ukazatel při vybíjení: cílové napětí, kolik mV zbývá. V pravítku tečkovaná čára cíle vybíjení. V tabulce cyklů „vybito na“.
- Dříve uložené body (s poměrem doby) dostanou výchozích 0,02 V.

## v1.13.6 — balancování (body podle SoC): bod se posune, když SoC přeroste a strop neomezuje

- Chyba: na další bod se přecházelo jen na konci cyklu. Když článek ke stropu bodu nedošel (žádný cyklus), balancování zůstalo
  v bodě „do 50 %“ i při SoC 65 % a nabíjelo dál se stropem 3,35 V. Teď: SoC ≥ SoC bodu a nejvyšší článek pod (strop − hystereze)
  → hned další bod (vstupním výkonem). Když strop omezuje, platí dál minimální počet cyklů.
- Stejně se opraví i start bez známého SoC (první takt bez dat z BMS začínal bodem 1).

## v1.13.5 — pruh vynuceného nabíjení/vybíjení ukazuje skutečný výkon baterie

- Dashboard: u „Vynucené nabíjení / vybíjení“ je vedle požadovaného výkonu i skutečný výkon baterie z měniče (obnova à 10 s).
  Když baterie plní méně než 85 % požadavku, jde opačným směrem nebo stojí, pruh to napíše (a kolik bloků je zapojeno);
  při datech starších než 3 min napíše, že skutečný výkon není znám. Jen web.

## v1.13.4 — ruční řízení: plynulý výkon od 0,01 kW, tlačítko „Klid baterie“

- Ruční nabíjení/vybíjení bere výkon s desetinnou čárkou i tečkou (dřív čárka = neplatné číslo poslané do měniče), ukazuje
  přepočet na W a nejmenší krok měniče (10 W). Neplatná hodnota se neodešle.
- „⏸ Klid baterie“ = vynucené vybíjení 0,01 kW (registr 1): baterie nekryje dům a nenabíjí se z přebytků; ruší Stop. Jen web.

## v1.13.3 — balancování: výchozí logika „napětí nejvyššího článku (body podle SoC)“

- Přepínač logiky je předvolený na body podle SoC a je uvedený jako první; „rozpětí článků“ zůstává jako druhá volba. Jen web.

## v1.13.2 — články přes celou obrazovku: napětí bloků vedle sebe

- V hlavičce (vedle výkonu baterie) napětí celého bloku pro všechny BMS lokality (B1, B2…), průměr na článek, SoC a rozdíl
  napětí mezi dvěma bloky. Jen web.

## v1.13.1 — články: dočasný živý graf, zvýraznění a detail článku

- Panel ⚖ Balancování bez běžícího balancování kreslí **dočasný graf** (napětí max/min/průměr, rozpětí, výkon bloku, SoC)
  z živých snímků po 5 s, které se čtou, dokud je okno otevřené. Nic se kvůli tomu neukládá; po zavření okna se graf zahodí.
- **Zvýraznění**: najetí myší na článek v tabulce zvýrazní jeho řádek v seznamu seřazeném podle napětí (seznam se na něj
  posune) a naopak.
- **Detail článku** (klik v tabulce nebo v seznamu): průběh napětí článku a průměru bloku — uložená historie
  (`bms_cells`, 1× za 5 min; při testu a nově i při balancování 1× za min) + živý úsek po 5 s. Období: jen živě / 6 h / 24 h /
  7 dní / 30 dní. Napětí, odchylka od mediánu, pořadí, teplota, trend, rozsah. Nový endpoint `GET /api/bms/cell/{modul}/{n}`.

## v1.13.0 — balancování: druhá logika „napětí nejvyššího článku“ (body podle SoC)

- Přepínač logiky před spuštěním: **Rozpětí článků** (dosavadní) / **Napětí nejvyššího článku (body podle SoC)**.
- Nová logika — globálně: vstupní výkon, poměr následujícího nabíjecího výkonu (0,75), poměr vybíjecího výkonu (0,2),
  prodleva mezi sníženími (30 s). Body (1–8): do SoC %, strop článku V, min. cyklů, hystereze V, poměr doby vybíjení, min. výkon.
  Výchozí: 50 % / 3,35 V · 85 % / 3,40 V · 95 % / 3,45 V · 98 % / 3,49 V · 100 % / 3,52 V.
- Průběh: začne se bodem podle aktuálního SoC. Nabíjí se vstupním výkonem; když nejvyšší článek dojde na (strop − hystereze),
  výkon se sníží poměrem (není to cyklus), nejníž na minimum bodu. Na minimu a při dosažení stropu přijde vybíjení
  (poměr výkonu × poslední nabíjecí výkon, po dobu poměr doby × doba posledního schodu nabíjení) — konec cyklu.
  Další cykly téhož bodu pokračují posledním výkonem. Na další bod (znovu vstupním výkonem) se jde, až je odjetý min. počet
  cyklů A SoC dosáhlo hodnoty bodu. Poslední bod ukončí balancování (SoC bodu, u 100 % od 99,5 %).
- Graf: strop bodu jako zelená schodová čára v panelu napětí; meze stop/návrat/finál se v této logice nekreslí. Ukazatel
  „nejvyšší článek vůči stropu bodu“, v pravítku čára stropu a (strop − hystereze). Report: tabulka cyklů se schody výkonu.
- Fáze čekání v této logice není. Pojistky (3,60 V, 2,80–3,65 V, výpadek dat, nejdelší běh, jistič) platí stejně.
- DB: `bms_balance_samples.ulim`; zafixované parametry se ukládají zvlášť pro každou logiku.

## v1.12.13 — bateriové bloky: kapacita se počítá sama

- V modulu měniče → 🔋 Bateriové bloky se po změně počtu modulů nebo kWh / modul kapacita bloku hned přepočítá
  (modulů × kWh / modul). Ruční přepis zůstává možný; když se liší od výpočtu, nabídne se „↺ dle modulů“.
  Uloží se až tlačítkem „💾 Uložit bloky“ (součet se propíše do plánovače jako dosud).

## v1.12.12 — energie článků na 3 desetinná místa

- Wh u článků (řádky pod pravítkem, bubliny v reportu, uložený výsledek) na 3 desetinná místa, poměr na 2.

## v1.12.11 — balancování: energie do/z každého článku a jejich poměr

- Pro každý článek se od začátku balancování sčítá energie do článku (nabíjení) a z článku (vybíjení):
  E += P_bloku × U_článku / ΣU_článků × Δt (články v sérii → stejný proud; P_bloku = `battery_power_N` z měniče).
- Na řádku článku pod pravítkem: ▲ do Wh · ▼ z Wh · poměr (z ÷ do). V reportu mapa poměrů všech článků po boxech,
  průměr, nejnižší a nejvyšší článek.
- Přesnost: výkon bloku přichází z měniče ~1× za 30 s (napětí článků à 5 s); proud přes balanční odpory BMS se nevidí.

## v1.12.10 — balancování přes EMSBOX: bez e-mailů o krocích, zámek řízení

- Oznámení „Vynucené nabíjení / Vybíjení do sítě“ vzniká na DVOU místech: v kolektoru (přímo čtené moduly) a v příjmu výsledků
  povelů z EMSBOXu. Potlačení pro zdroj `bms_balance` bylo od 1.12.2 jen v kolektoru → u měniče čteného přes box e-maily chodily dál.
  Teď je i v `ems/emsbox/ingest_routes.py`.
- Zámek řízení při testu baterie / balancování platí i pro moduly přes EMSBOX (ruční a cizí povely se odmítnou už při výdeji boxu).

## v1.12.9 — stav 4220 při nuceném režimu už není „alarm“

- Kolektor bral každé stavové slovo 0x1xxx jako alarm. Stav 4220 (0x107C), který Solis hlásí při nuceném nabíjení/vybíjení,
  tak při každém přepnutí kroku vytvořil události „⚠ Solis alarm 107C“ a „✓ Solis zpět v normálu“ (a e-maily). Alarm je teď jen
  kód, jehož hex zápis tvoří samé číslice (1012 OV-G-F, 1019 IGFOL-F…).

## v1.12.8 — balancování: výchozí poměr vybíjecího výkonu 0,5

- `dis_p_ratio` výchozí 0,5 (dřív 1,0). Uložené („zafixované“) hodnoty a běžící balancování se nemění.

## v1.12.7 — balancování: tři poměry místo doby návratu

- Výkony a časy se počítají vždy z právě proběhlého nabíjení:
  nabíjení dalšího cyklu = `chg_ratio` × nabíjecí výkon tohoto cyklu (výchozí 0,5);
  vybíjecí výkon = `dis_p_ratio` × nabíjecí výkon tohoto cyklu (výchozí 1,0);
  doba vybíjení = `dis_t_ratio` × doba nabíjení tohoto cyklu (výchozí 0,5).
- Doba návratu se dál měří a ukazuje, ale výkon už neřídí; parametr „cílová doba návratu“ zrušen.
- Při vybíjení je vidět, kolik zbývá a z čeho se doba spočítala. Tabulka cyklů má zvlášť nabíjecí a vybíjecí výkon.
- Starší záznamy: dřívější `dis_ratio` (poměr doby) se čte jako `dis_t_ratio`.

## v1.12.6 — graf balancování: značky změn parametrů; balancování na dashboardu

- Každá změna parametrů za běhu má v grafu svislou tečkovanou stopu se značkou ✎ (živě i v historii); po najetí kurzorem
  bublina ukáže čas, kdo změnil a co z jaké hodnoty na jakou. Jen web.
- Dashboard: pruh „⚖ Běží balancování baterie B1“ (cyklus, krok, výkon, rozpětí článků vůči mezi) s upozorněním, že řízení
  baterie je nadřazeno plánovači, časovému plánu i ručním povelům. Jen web.

## v1.12.5 — ukazatel živého čtení zná balancování

- Během ⚖ balancování čte box články po 5 s bez ohledu na otevřené okno; řádek „Živě“ to teď říká
  („běží balancování, čtení pokračuje i po zavření okna až do jeho konce“). Jen web.

## v1.12.4 — graf balancování: čtvrtý panel SoC

- Pod výkonem je panel „SoC podle BMS (%)“ na stejné časové ose (živě i v historii; data se ukládala už od 1.12.0).

## v1.12.3 — balancování: e-mail při spuštění a po skončení

- Při spuštění balancování přijde oznámení, že řízení baterie je po dobu běhu nadřazeno plánovači, pravidlům i ručním povelům;
  po skončení (dokončeno / zastaveno / přerušeno, i pojistkou kolektoru) přijde oznámení s výsledkem. Kroky cyklů se neoznamují;
  oznámení o vynuceném nabíjení/vybíjení z ostatních zdrojů chodí dál.

## v1.12.2 — balancování neposílá oznámení o každém kroku

- Povely se zdrojem `bms_balance` (nabíjení / čekání / vybíjení / návrat do Self-Use) už nevytvářejí událost ani e-mail
  „Vynucené nabíjení / Vybíjení do sítě“. Ostatní zdroje (ručně, plánovač, časový plán, test baterie) oznamují dál.

## v1.12.1 — balancování: parametry stále rozbalené, tlačítko „Změnit parametry balancování“

- Blok parametrů je vidět i za běhu (dřív sbalený); tlačítko pro zápis změn do běžícího balancování se jmenuje
  „✎ Změnit parametry balancování“, vedle něj „📌 Zafixovat pro příští balancování“.

## v1.12.0 — ⚖ balancování bloku podle článků z BMS

- **Nové: balancování** (celá obrazovka článků → tlačítko „⚖ Balancování“). TERA převezme řízení baterie a opakuje cyklus:
  nabíjení výkonem P, dokud rozpětí článků (max − min) nedosáhne meze (výchozí 0,05 V) → čekání bez krytí domu, dokud rozpětí
  neklesne pod mez návratu (výchozí 0,002 V) → vybíjení stejným výkonem po dobu poměr × doba nabíjení (výchozí 0,5) → další cyklus
  s výkonem upraveným poměrem cílová / změřená doba návratu (cíl výchozí 10 min, krok 0,25× až 2×, strop = plný výkon).
- **Konec**: hotovo, když proběhne celý cyklus, ve kterém rozpětí nepřekročilo finální rozpětí (výchozí 0,03 V). Záložně: výkon dalšího
  cyklu pod minimem, nejdelší běh (12 h), ruční stop. Pojistky: článek mimo 2,80–3,65 V, BMS bez dat > 180 s, strop článku 3,60 V
  ukončí nabíjení cyklu, hlavní jistič omezuje nabíjecí výkon, vybíjení se přeskočí pod 10 % SoC.
- **Zobrazení**: ukazatele (rozpětí vůči mezi, nejvyšší/nejnižší článek, výkon cyklu, doba návratu), graf o třech panelech nad společným
  časem (napětí max/min/průměr · rozpětí s mezemi · výkon povel/změřeno) s pruhy kroků a čísly cyklů; kolečko = zoom, tažení = posun,
  šipky = krok po 5s vzorku. Pravítko 3,1–3,6 V a pod ním všechny články seřazené podle napětí (číslo, box/pozice), řádky se animovaně
  přeskupují.
- **Parametry** lze měnit za běhu (zapisují se do záznamu), „📌 zafixovat“ je uloží jako výchozí. **Historie** s reportem, tabulkou cyklů,
  parametry a celou křivkou.
- Technicky: řídicí smyčka à 5 s běží v API (má živé snímky článků), povely jdou frontou se zdrojem `bms_balance`, modul měniče je zamčený
  jako při testu baterie; kolektor hlídá tep smyčky a při výpadku vrátí měnič do Self-Use. Tabulky `bms_balance`, `bms_balance_samples`,
  `bms_balance_defaults`. BMS se jen čte. Agent na boxu se nemění.
- Neověřeno na živém měniči: chování Solisu při nuceném nabíjení 0,1 kW ve fázi čekání.

## v1.11.8 — nový modul se ukládá i s EMSBOXem a portem

- **Moduly**: „Přidat modul“ ukládal jen základ — EMSBOX, transport a sériový port se zahodily (uměla je jen úprava), takže box o novém
  modulu nevěděl. Teď se uloží hned při založení.
- Hláška při duplicitním ID modulu říká, že jde o ID modulu, ne o Modbus adresu.

## v1.11.7 — USB převodníky boxu ve formuláři modulu, BMW dotazy po restartu, strop článku max. 3,60 V

- **Moduly**: po výběru EMSBOXu a transportu RS485 se zobrazí USB sériové převodníky vložené v boxu (cesta /dev/serial/by-id/…, ttyUSBn,
  kdo port používá / volný, zda ho agent už vidí) s tlačítkem „použít“. Box seznam posílá v heartbeatu (čte hostitele, takže vidí i
  převodník vložený za chodu); aby agent nový převodník mohl používat, je potřeba ho jednou aktualizovat. Vyžaduje aktualizaci agenta.
- **BMW CarData**: čas posledního REST dotazu se ukládá do DB (`car_accounts.last_rest_at`) — restart kolektoru už nespustí dotaz navíc.
  (21. 11. po ~12 nasazeních došel denní rozpočet 45 dotazů už ve 12:05 a X3, který nestreamuje, zůstal do půlnoci UTC bez dat.)
- **Test baterie**: strop článku lze nastavit nejvýš na 3,60 V (mez datového listu); popisek upřesňuje, že jde o konec nabíjení v testu.

## v1.11.6 — test baterie: strop článku podle datového listu, pojistky z přímého BMS

- Nový parametr testu **strop článku** (výchozí 3,60 V = 54 V / 15 článků, horní mez nabíjecího napětí H48050): jakmile nejvyšší článek
  testovaného bloku při nabíjení stropu dosáhne, nabíjení se ukončí a test pokračuje výdrží a vybíjením (nepřeruší se), i když SoC není 100 %.
- Pojistky testu (max/min článek, teplota) berou data z přímého BMS (Pylontech SC0500), je-li k dispozici a čerstvé (≤ 90 s); jinak z měniče jako dosud.
  `bms_cell_vmax`, `bms_cell_vmin`, `bms_temp_max` se proto ukládají plným tempem (30 s). Tvrdé přerušení při > 3,65 V zůstává.
- Týká se jen testu baterie; do nastavení BMS ani měniče se nezasahuje.

## v1.11.5 — teploty článků po restartu serveru

- Po restartu API zmizely teploty článků až na minutu (živé snímky nesou jen napětí a paměť byla prázdná) a první uložený řádek
  mohl být bez teplot. Nově se chybějící teploty doplní z posledního uloženého řádku.

## v1.11.4 — články BMS: směr a výkon bloku, trend každého článku

- Celá obrazovka článků: velký ukazatel bloku — modrá šipka nahoru = nabíjení, červená dolů = vybíjení, s výkonem v kW a proudem
  (výkon z měniče `battery_power_N`, znaménko ověřené; bez měniče U × I z BMS).
- U každého článku šipka trendu napětí z posledních až 60 snímků (živě ≈ 5 min): ▲ modrá roste, ▼ červená klesá, sytost podle rychlosti
  vůči nejrychleji rostoucímu / klesajícímu článku; v nápovědě buňky rychlost v mV/min. Historie pro trend je v paměti serveru.

## v1.11.3 — články BMS přes celou obrazovku

- Výrazné tlačítko „⛶ Zvětšit na celou obrazovku“ u mapy článků: napětí všech článků a pod nimi teploty ve dvou tabulkách s větším písmem,
  živý ukazatel zůstává, zavření tlačítkem nebo Esc. Teploty jsou podbarvené odchylkou od mediánu teplot.
- Čísla v podbarvených buňkách mají tmavý inkoust (čitelnost v tmavém vzhledu). Změna jen ve webu, agent EMSBOXu se nemění.

## v1.11.2 — oprava živého čtení článků

- Agent při živém čtení BMS posílal jen souhrn bez napětí článků (pole se přidávala jen v běžném cyklu). Opraveno; změna je jen v agentovi EMSBOXu.

## v1.11.1 — živé sledování článků BMS, širší detail baterie

- Detail baterie je širší (780 px), mapa 11 × 15 článků se vejde bez vodorovného posuvníku.
- **Živé sledování**: dokud je okno s články otevřené, UI to hlásí serveru a EMSBOX čte všechny články každých 5 s
  (nastavení `settings.live` v konfiguraci boxu, platí 60 s od posledního ohlášení; stav jen v paměti API). Po zavření okna se čtení
  samo vrátí na 1× za minutu. Ukazatel „Živě — čte se každých N s“ se skutečně změřeným rozestupem snímků a animovaným odpočtem do dalšího čtení.
- Ukládání do historie se živým čtením nemění (1× za 5 min, při testu baterie 1× za min).
- Teploty článků se živě nečtou (jen napětí): zůstávají v detailu baterie pod přepínačem „zobrazit teploty“ a obnovují se 1× za minutu.

## v1.11.0 — BMS Pylontech SC0500 po RS485: všechny články bloku

- Nový adaptér `pylontech_sc0500` (Modbus RTU přes EMSBOX, 9600 Bd 8N1, jen čtení). Mapa registrů nalezena průchodem na pilotu 21. 11. 2026
  (není z dokumentace výrobce): souhrn 4352+, napětí modulů 5216+, teploty modulů 5296+, napětí článků 5376+ (mV), teploty článků 6144+.
- Souhrn bloku jako metriky `bms_*` (napětí, proud, SoC, min/max článek a jeho číslo, rozptyl, teploty).
- Napětí a teploty všech článků v tabulce `bms_cells` (jeden řádek = blok a okamžik, hodnoty v polích): 1× za 5 min, při testu baterie 1× za min.
- Dashboard → detail baterie: mapa článků po modulech s odchylkou od mediánu bloku, přepínač napětí / teploty.
- Moduly: nový model „Pylontech SC0500“ (typ senzor), volba adresy a bateriového bloku.
- EMSBOX: update skript mapuje do kontejneru všechny RS485 převodníky pod jejich /dev/serial/by-id/… cestou (nutná jednorázová úprava skriptu na boxu).
- Znaménko proudu při vybíjení (registr 4357) zatím neověřeno; vyhodnocení testu baterie po všech článcích přijde v další verzi.

## v1.10.10 — hlídání řízeného vypnutí měniče (Solis 33121)

- Nález 21. 11. 06:40:16–06:40:38: měnič při zdravé síti na 22 s vypnul výstup včetně zálohy; 33095 beze změny, žádný alarm,
  ale 33121 šel 1033 → 1036 (bit 2 „control shutdown“) → 1034 (bit 1 inicializace) → 1033. TERA v tu dobu nic neposlala.
- Nová metrika `inverter_op_status` (33121): EMSBOX ji čte à 5 s jedním dotazem, server ji **ukládá jen při změně** (+ 1× za hodinu).
- Každé řízené vypnutí → provozní událost s časem a délkou + notifikace. Po deployi „aktualizovat agenta“.

## v1.10.9 — kWh baterie na dashboardu i bez testu (jmenovitě)

- Blok bez aplikované křivky z testu (nová instalace, po „vrátit jmenovité“) ukazuje kWh lineárně ze jmenovité kapacity nad dnem
  (pevně 10 %) s označením „jmenovitě“; po testu a ⚡ použít se přepne na změřené. Lze i smíšeně po blocích.
- „Využitelné“ je vždy nad 10 % SoC bez ohledu na dno testu (5–20 %). Nově i **celková kapacita 0–100 %** a energie teď celkem:
  část pod dnem testu se dopočítá sklonem nejnižších 10 % změřené křivky (pod dno test baterii nepouští).
- ⚡ použít u testu jen části bloků přepíše křivku jen testovaných bloků.

## v1.10.8 — test baterie jen na zapnutých blocích

- **Testované bloky**: test baterie pozná, které baterie měnič právě vidí (čerstvé SoC > 0 a napětí packu > 100 V), a jmenovitou kapacitu,
  výchozí výkony (0,1 C) i SoH počítá jen z nich (jeden blok = 26,40 kWh místo 52,80). Ve formuláři zaškrtávátka B1/B2 (vypnutý blok označen),
  volbu lze ručně změnit. Dno/strop se řídí SoC testovaných bloků, ochrany článků/teplot také; do parametrů testu se ukládá `active_blocks`.
- Bateriové bloky: kapacity jako DOUBLE + zaokrouhlení (konec 26,399999618530273).

## v1.10.7 — rychlé okno čtení měniče + události alarmů Solis

- **Rychlé okno** (hledání ranních výpadků zálohy 18.–20. 11.): modul s `params.fast_window = "06:15-06:45"` (čas Praha, víc oken čárkou)
  čte EMSBOX v tom okně navíc po ~1 s lehkým čtením (3 dotazy): napětí sítě L1–3, proudy měniče L1–3, AC výkon, frekvence podle
  měniče (33094, k ověření), síť (33130), dům/záloha (33147/33148), baterie 1 (33149), stav 33095 a fault slova 33116–33121 jednotlivě
  (`inverter_fault_w1…w6`). Plný cyklus à 30 s běží dál. Jen přes EMSBOX (po deployi „aktualizovat agenta“).
- **Události**: každý alarmový stav měniče 0x1xxx (např. 4114 = 1012 OV-G-F) → provozní událost + notifikace, při návratu událost s dobou trvání.

## v1.10.6 — Rozpis spotřeby a 33149 = baterie 1
- Detail domu: řádky záložní okruh (33148), dům dle měniče (33147), ztráty měniče (DC − AC), „mimo měnič (vidí jen elektroměr: wallbox, TČ…)“ = bilance − 33147 − ztráty. Lekce 15. 11.: bilance 13,1 = záloha 4,5 ∪ dům 7,0 + ztráty 1,4 + ~4,7 mimo.
- 33149 (battery_power_inv) = výkon JEN baterie 1 (ověřeno na testu 5. 11.: kopíruje B1, B2 9–10 kW v něm chybí) — popisky v detailu, schématu, auditu a registrech srovnávají s B1.

## v1.10.5 — Detail baterie: plán vs. řízení
- Při vypnutém plánovači řádek „🧠 plán (plánovač vypnutý — neřídí)“ s akcí v závorce místo „plánovač teď“ (15. 11.: „nabíjení z FVE“ působilo jako aktivní řízení).

## v1.10.4 — Strop exportu z měřené dodávky
- `discharge_cap`: povolené vybíjení = aktuální vybíjení + (strop − měřená dodávka z elektroměru) − rezerva `EMS_EXPORT_RESERVE_KW` (0,5 kW). Dřív „strop − FVE + 0,3“, které ignorovalo spotřebu: 15. 11. FVE 20,4 ≥ strop 19,9 → vybíjení zakázáno, přitom dodávka jen 4,6 kW (wallbox ~9–11 kW za elektroměrem). Fallback na FVE pravidlo jen bez elektroměru. Důvody povelů uvádějí dodávku i FVE.

## v1.10.3 — Elektroměr po fázích, LCD GRID/LOAD jako displej, oprava „zálohy“
- Sken 13. 11.: 33153–33158 NEJSOU záloha (22 V při 246 V na displeji; tvar kopíruje proudy měniče) → metriky backup_voltage/current_l* se už nepublikují; `backup_load_power` (33148) zůstává. Skutečný 3f blok zálohy se hledá (není v 33100–33400).
- Nový blok **33251..33282 = elektroměr (CT)**: `meter_voltage_l1..3` (×0,1 V), `meter_current_l1..3` (×0,01 A), `meter_power_l1..3` (s32 W), `meter_apparent_l1..3` (s32 VA), `meter_frequency`; 1×/min; skupina „⚡ Elektroměr (CT) po fázích“ v Modulech; audit registrů aktualizován.
- LCD GRID: sloupce Měnič L1–L3 a CT L1–L3 (napětí, proud, činný výkon, celkem, frekvence) jako displej. LCD LOAD: Síť · Záloha · Smart load × Energie (dnes/celkem) · Napětí · Proud · Činný · Zdánlivý výkon po fázích; záloha se doplní po nalezení bloku (`backup_*_l*`, `energy_backup_today/total`).

## v1.10.2 — LCD PV jako na displeji; MPPT trvale 1×/min
- PV obrazovka: řádek „Výkon FVE · Výroba dnes · Výroba celkem“, pod ním vždy MPPT1–4 (napětí, proud, výkon).
- `keep_metric`: MPPT veličiny mimo diagnostické okno se už nezahazují, ale ukládají jako pomalé (1×/min, server i EMSBOX ingest); v okně dál plné rozlišení.

## v1.10.1 — LCD panel: menu jako na displeji, podmenu, ◀ Zpět, sloupcová historie
- Navigace zásobníkem obrazovek (sessionStorage): HOME (schéma) → „MENU = ENTER“ → HLAVNÍ MENU (INFORMACE O ELEKTRÁRNĚ · VÝSTRAHY · NASTAVENÍ SYSTÉMU · SERVISNÍ NASTAVENÍ); ◀ Zpět v liště vrací o úroveň i z podmenu.
- INFORMACE O ELEKTRÁRNĚ: záložky PV · BATT · GRID · LOAD · MORE, každá s „📊 Historie … = ENTER“ → obrazovka historie se záložkami MĚSÍC (dny) · ROK (měsíce) · CELKEM (roky), ‹ › posun období, sloupce (výroba / nabíjení+vybíjení / nákup+prodej / spotřeba), součty za období. MORE = měnič + čítače dnes/celkem.
- NASTAVENÍ SYSTÉMU podmenu: REŽIM ÚLOŽIŠTĚ (plánovač: režim, strop exportu, rezerva, limity), NASTAVENÍ BATERIE (bloky, SoH, využitelná z testu, limity proudu, záložní SoC), ZÁKLADNÍ (čas, lokalita, verze), CHYTRÉ VÝSTUPY (výstupy, TČ, wallbox), PŘIPOJENÍ K SÍTI (jistič, strop, napětí fází), DALŠÍ FUNKCE (odkazy). SERVISNÍ NASTAVENÍ jen admin (moduly, diagnostika, EMSBOXy, uživatelé). Hodnoty jen pro čtení, úpravy odkazem do TERA stránek.
- VÝSTRAHY: aktivní výstrahy/události lokality.
- API `GET /api/localities/{loc}/energy-history?period=day|month|year&at=YYYY-MM|YYYY` (`ems/energyhist`): z denních čítačů měniče (energy_*_today, max za pražský den přes samples_15m, součet přes zařízení) → pv, bat_chg, bat_dis, imp, exp, load + součty + prev/next.

## v1.10.0 — Rozhraní dashboardu podle role: „Panel měniče (LCD)“
- Nová vrstva **rozhraní dashboardu** (`flow` = schéma TERA, `lcd` = panel měniče), nezávislá na barevném motivu. Výchozí podle role (`custom_roles.dashboard_layout`, Uživatelé → Role → „rozhraní dashboardu“), vlastní volba uživatele ve Vzhled → 📟 Rozhraní dashboardu (`ui_prefs.dashboard_layout`, „podle role“ = reset). `/auth/me` vrací `dashboard_layout` a `dashboard_layout_role`; po přihlášení se profil načte hned (ne až po F5).
- Role **LCD** (viewer, rozhraní lcd) se založí automaticky.
- `components/DashboardLcd.jsx`: modrá lišta se stavem měniče a časem, záložky STAV (schéma toku ve stylu displeje: FVE → měnič → dům/záloha/síť, baterie B1/B2 s SoC, napětím a využitelnými kWh, souhrn dne) · PV (výkon, dnes/celkem, MPPT U/I/P je-li diagnostika) · BATT (nabito/vybito dnes/celkem, Baterie 1/2: model z bloků, U, I, P, SoC, SoH, teplota, články, jmenovitá, využitelné z testu; 🧪 test) · GRID (nákup/prodej, měnič L1–L3 U/I/S, elektroměr, strop exportu) · LOAD (dům bilance/měnič, záloha L1–L3) · MORE (modul, stav, porucha, teplota, poslední vzorek, kdo čte) · ENERGIE (čítače dnes/celkem; grafy měsíc/rok/celkem v dalším kroku).
- Virtuální plocha 960×540 škálovaná na šířku kontejneru (ResizeObserver, reaguje na otočení telefonu). Ostatní stránky beze změny; název zůstává TERA EMS.

## v1.9.12 — EMSBOX localui: skutečný IP režim Wi-Fi
- `/api/network` vrací `ipmode` (dhcp/static + adresa, brána, DNS z profilu NM); select a pole se předvyplní podle reality (dřív vždy „DHCP“, i když profil měl pevnou 192.168.6.110/24 — lekce 10. 11.: síť je /23, box přes bránu k 192.168.7.x nedosáhl na odpovědi). Nápověda u masky.

## v1.9.11 — Čtení zařízení: tvrdý timeout + automatický re-init po tichém záseku
- Server (`poll_device`): `asyncio.wait_for(read, EMS_READ_TIMEOUT_S=45)`; `reinit_stale`: modul bez platného vzorku > `EMS_STALE_REINIT_S` (300 s) → adaptér zavřít a odebrat, reconcile ho vytvoří znovu. Nové záznamy mají `last_ok` od připojení.
- EMSBOX agent: totéž v `poll_once` (timeout 45 s, bez vzorku 5 min → adaptér zahodit, `_reconcile` hned v dalším cyklu). Lekce 10. 11.: go-e na boxu po výpadku proudu 2 h bez vzorku a bez chyby, Solis na stejném boxu v pořádku.
- Na box se dostane přes Emsboxy → „aktualizovat agenta“ (git pull + rebuild) po pushi této verze.

## v1.9.10 — Ruční povel s cílem SoC drží do cíle
- Plánovač přebíjel ruční force po 30 min (`MANUAL_OVERRIDE_SEC`) i když měl `target_soc` („nabít na 100 %“) — 10. 11. dvakrát zrušen před dosažením cíle. Teď: povel s cílem plánovač nechává, ukončí ho `tick_soc_targets` při dosažení cíle; pojistka `EMS_MANUAL_TARGET_MAX_SEC` (12 h). Ruční povel bez cíle dál 30 min.

## v1.9.9 — Box baterie: využitelná energie explicitně
- Při aplikované křivce je box vyšší: řádek „využitelné do 10 %: 3,2 z 36,9 kWh“ pod hlavní hodnotou; v podboxech B1/B2 samostatný řádek „1,1 z 12,7 kWh“ (využitelné teď / plná baterie). Desktop i mobil, viewBox se zvětší.
- Detail baterie: řádky per blok „B1: 38 % → využitelné / plná“, „využitelná kapacita plné baterie (100 → dno)“, „jmenovitě by teď bylo nad dnem“.

## v1.9.8 — ⚡ použito · vrátit jmenovité
- U aktivního testu je „⚡ použito · vrátit jmenovité“ tlačítko (po výměně článků bez čekání na nový test); ⚡ použít u jiného testu nahradí aktivní (potvrzení to říká).

## v1.9.7 — ⚡ Změřené kWh bloků na dashboardu
- `battery_blocks` += `curve` ([[SoC, využitelné kWh do dna testu]] po 1 %), `curve_test_id`, `curve_applied_at`, `curve_floor_pct`. Křivka z vybíjecího kroku testu (kumulativní energie vs. SoC bloku, extrapolace nad začátek vybíjení); přežije editaci bloků.
- `POST /api/battery-test/test/{id}/apply` (právo control) — aplikuje křivku do bloků (bloky založí, když nejsou); `DELETE /blocks/{module}/curve`; `GET /{locality}/energy` → per blok SoC, kWh využitelných, kWh do 100 %, jmenovitě; celkem.
- Test baterie: v historii u dokončeného testu ⚡ použít / ⚡ použito, řádek „dashboard počítá kWh bloků podle testu #N · zrušit“.
- Dashboard: v boxu baterie a podboxech B1/B2 vedle % malé „x.x kWh“ (využitelné do dna), v detailu baterie řádky „⚡ využitelné teď“, „využitelná kapacita celkem (do 100 %) z jmenovitých“; plánovač dál na jmenovité.

## v1.9.6 — Články baterie: ovládání okna v jednom řádku
- Šipky ◀ ▶, „teď“ a rozsah přesunuty z hlavičky do řádku „Období: 6 h … 30 dní“ vpravo (jako u MPPT); −/+ zrušeno (duplikovalo tlačítka období).

## v1.9.5 — Šipky ◀ ▶ u všech grafů s historií
- `components/NavArrows.jsx` (◀ ▶ + popisek rozsahu). Nově: teploty aku (posun o zvolené okno, `aggregate offset`), spotová křivka (`/market/spot-curve?offset_days`), tepelné čerpadlo (`/heat-pump/series?offset_h`), detail dne wallboxu (den zpět/vpřed, ▶ zakázáno u dneška). Změna okna vrací na „teď“.
- Dashboard (modul, přehled, články, MPPT) a měsíc wallboxu šipky už měly. Předpověď a test baterie bez posunu (nemají historii, resp. mají vlastní osu).

## v1.9.4 — Jednotný kurzor všech grafů + výchozí okno 24 h
- `components/CursorBox.jsx`: společný box u křížového kurzoru (pravidlo jako u testu baterie — ~48 px vedle kurzoru, u pravého okraje vlevo, svisle u kurzoru a uvnitř grafu, nikdy pod kurzorem) + jednotná svislá čára (`CURSOR_LINE`).
- Použito v TimeChart (graf modulu), MultiChart (přehled, články, MPPT), SpotCurve, TempChart (teploty — dřív řádek pod grafem), ForecastChart (dřív řádek pod grafem), HeatPump (dřív roh), EvPanel detail dne (dřív roh).
- Výchozí okno 24 h: graf modulu na dashboardu (dřív 6 h), tepelné čerpadlo (dřív 48 h). Ostatní už 24 h; test baterie beze změny.

## v1.9.3 — Opravy vyhodnocení
- Test bez bloků v parametrech (starší) → při vyhodnocení aktuální bloky modulu, jinak jmenovitá ÷ počet packů (jmen. kWh a SoH bloku už nejsou „—“).
- Kroky po 10 % jen ve směru kroku (žádné „100→90: 0,00“ u nabíjení); číslo článku 0 = BMS nehlásí → ignorováno; oddělovače mezi kroky v UI.

## v1.9.2 — Pravidlo „SoC skok“: kapacita článků vs. okno BMS
- Per blok kWh na každých 10 % SoC (BMS) v obou směrech (`soc_steps`); kroky s < 50 % mediánu zdravých kroků = skok (`jump_steps`).
- `capacity_linear_kwh` = medián zdravých kroků × 10 (co články mají); `window_ratio` = využitelná ÷ lineární; 🟡 < 0,85, 🔴 < 0,7 s textem „okno zavírají jednotlivé články, po výměně/vyvážení lze čekat návrat k ≈ X kWh“ a zónami skoku s vedoucím článkem.
- UI/DOCX/XLSX: sloupec „články (lin.) kWh“, kroky po 10 % (skok červeně), list „Kroky SoC“.

## v1.9.1 — Účinnost bloku jen při uzavřeném cyklu
- Per blok: `efficiency_pct` jen když SoC bloku na začátku nabíjení ≈ na konci vybíjení (±2 %) a výsledek ≤ 100 %; jinak `balance_pct` (vybito ÷ nabito) a při > 100 % nález 🟡 „SoC bloku z BMS není konzistentní“ (B1 test #1: 11,00 in / 12,17 out).
- Report DOCX/XLSX a UI ukazují „— (bilance X %)“ místo nesmyslné účinnosti.

## v1.9.0 — Bateriové bloky, vyhodnocení testu po blocích a článcích, report DOCX/XLSX
- **Bloky** (`battery_blocks`, Moduly → Solis hybrid → 🔋 Bateriové bloky): B1…Bn = bateriové vstupy měniče; název, počet modulů × model × kWh/modul (nebo kapacita přímo), články/modul, instalace, poznámka. Součet se propíše do `planner_config.capacity_kwh`. Bez bloků se kapacita dělí rovnoměrně podle počtu packů.
- Test ukládá bloky do `params.blocks` (historie zůstává přesná); výsledek nese `blocks[]` (SoH per blok) a `assess`.
- **Vyhodnocení** (`ems/battest/assess.py`, prahy v `THRESHOLDS`): 1 využitelná kWh bloku vs. jmenovitá (SoH) → 2 asymetrie bloků (blok zastaví, druhý jede) → 3 omezující / stále extrémní článek (číslo, modul, pozice) → 4 Δ v kolenech pod zátěží → 5 plató a klid informativně. Klid = ≥ 20 min bez proudu. Semafor 🟢🟡🔴 per blok i celek, texty nálezů.
- `GET /api/battery-test/test/{id}/assess[?recompute=1]` (uloží do result u ukončených testů), `/report.docx`, `/report.xlsx` (python-docx, openpyxl, matplotlib — nové závislosti v image).
- UI: 📄 report v historii i detailu → vyhodnocení po blocích, tabulka článků/Δ, stažení DOCX/XLSX, ↻ přepočet. Dialog testu ukazuje bloky, kapacita je při zadaných blocích jen pro čtení. Výsledky celku na 2 desetinná místa.

## v1.8.34 — Graf testu: karty kroků s rekapitulací
- API `steps`: za každý krok t_from/t_to, minuty, SoC od → do, příjem/výdej celkem a B1/B2 (kWh, z battery_power/_1/_2).
- Graf: popisky kroků místo textů v ploše jako karty nad grafem (kaskádově při kolizi, vodicí čárka k začátku kroku): název · čas · délka · SoC, příjem/výdej celkem, B1 · B2.

## v1.8.33 — Oprava: strop 100 % nedosažitelný (průměr SoC packů)
- `battery_soc` = průměr packů (99 + 100 = 99,5 %) → engine porovnával 99,5 ≥ 100 → test stál na nabíjení. Prahy (dno, strop, snímky po 10 %) teď používají SoC zaokrouhlené na celé %.
- Pojistka: pokud kterýkoli pack hlásí ≥ strop a BMS nenabíjí (|P| < 300 W) déle než 10 min od začátku kroku, strop se bere jako dosažený (zapíše se do protokolu).
- Při přechodu na výdrž se dopíše chybějící snímek stropu.

## v1.8.32 — Live blok testu: nabito/vybito per pack
- `/battest/current|test` live += `e1/e2_chg_kwh`, `e1/e2_dis_kwh` (z `battery_power_1/2` od začátku kroku).
- UI: „nabito bat. 1 / 2“ a „vybito bat. 1 / 2“ vedle celkových hodnot.

## v1.8.31 — Tabulka snímků: Δ článků
- Sloupce „článek bat. 1/2“: třetí řádek „Δ NNN mV“ (max − min).

## v1.8.30 — Tabulka snímků: čísla článků
- Snímky ukládají i `cell_nmin/nmax_1/2` a `cpm_1/2` (články na modul); starší snímky dopočet z telemetrie.
- Sloupce „článek bat. 1/2“: dva řádky „min 3.126 V · čl. 162 (modul 11, poz. 12)“ / „max …“ — stejný zápis jako u nejslabších článků.

## v1.8.29 — Tabulka snímků: články per pack
- `battery_test_snapshots` += `cell_vmin_1/vmax_1/vmin_2/vmax_2` (nové snímky), starší dopočet z telemetrie k času snímku (`metrics_at`).
- Tabulka: sloupce „SoC bat. 1 / 2“, „kWh bat. 1 / 2“, „článek bat. 1 min / max V“, „článek bat. 2 min / max V“.

## v1.8.28 — Sloupce testu: karty nad vrcholky, kaskádově
- Hodnoty (celkem kWh, baterie 1 / 2, min · kW) v kartách nad vrcholky sloupců; při kolizi řádek výš (jako u wallboxu); nad osou jen „⬆ 40 %“.

## v1.8.27 — Sloupce testu: popisky pod osou X
- Nad osou jen „⬆ 40 %“; pod osou tři řádky: celkem kWh (barva směru), baterie 1 / 2 kWh, minuty · ⌀ kW.

## v1.8.26 — Kurzorový box testu vedle kurzoru
- Graf testu: box jede s kurzorem ~48 px vpravo (u pravého okraje vlevo), svisle u kurzoru, nikdy pod ním.

## v1.8.25 — Test baterie: výkon do baterie 1 / 2
- Graf: řady „výkon baterie 1“ (fialová) a „výkon baterie 2“ (tyrkys) v kW na levé ose; v kurzorovém boxu; živé hodnoty „baterie 1 / 2 kW“. `series` nese `bat1_w/bat2_w`.

## v1.8.24 — Popisky úseků jako karty bez překryvu
- Detail dne: každý úsek má kartu (pozadí, barevný rámeček, 3 řádky + ✏) nad křivkou; při kolizi se karta posune do dalšího řádku, pásmo se zvětší; vodicí čárka k úseku.

## v1.8.23 — Záporný důkaz od startu relace + ruční volba auta
- NOCHARGING od auta ≥ start relace − 60 s (dřív +45 s → ve stejné minutě se nepoužil), relace ≥ 2 min, wallbox > 0,5 kW → −3.
- Panel wallboxu: výběr „🚘 auto u wallboxu“ u živého stavu (právo control) → `PUT /api/ev/sessions/{id}/car`; automat ruční volbu přepíše jen silným důkazem (skóre ≥ 3).

## v1.8.22 — Oprava záporného důkazu
- „wallbox nabíjí“ = výkon > 0,5 kW z telemetrie (dřív navíc vyžadován aktivní povel EMS `ev_set` → při nabíjení bez cíle TERA se −3 nepoužilo). Skóre aut se loguje à 20 s.

## v1.8.21 — Které auto nabíjí: záporný důkaz, REST kick, dashboard nehádá
- Čerstvé `NOCHARGING` od auta (≥ 45 s po startu relace), zatímco wallbox nabíjí > 0,5 kW → −3 (auto to není).
- Relace bez rozhodnutí → jednou vyžádat REST u auta bez čerstvých dat (X3 nemá stream) — 1 dotaz z rozpočtu.
- Dashboard: při více autech bez rozhodnutí kolektoru žádný kabel k autu (dřív „přiřazený wallbox“ o 1 bod určil špatné auto).

## v1.8.20 — Popisky nad křivkou; sloupce testu na časové ose s packy
- Detail dne wallboxu: popisky aut (auto / kWh · doba / místo / ✏) v pásmu NAD křivkou výkonu, svislá značka na úsek.
- Test baterie: sloupce po 10 % kreslené na stejné časové ose jako graf nad nimi (od předchozího snímku do tohoto); uvnitř dva podsloupce
  = kWh do/z baterie 1 (fialová) a 2 (tyrkys) za úsek (`e1_kwh`/`e2_kwh` dopočet z `battery_power_1/2` při čtení, `t_from`).

## v1.8.19 — Kurzorový box mimo kurzor
- Detail dne wallboxu i graf testu: info box je ukotvený v horním rohu grafu na opačné straně, než je kurzor (přeskočí, když kurzor přejde polovinu) — nikdy nezakrývá místo, kam uživatel kliká.

## v1.8.18 — Ručně pojmenované nabíječky
- `geo_places` (lat, lon, okruh 150 m, provozovatel, název): mají přednost před OSM/OCM (ČEZ Unčovice v žádné databázi není).
  Detail dne: u úseku bez provozovatele „✏ pojmenovat nabíječku“ (admin) → dialog → hned se propíše; Auta → 📍 Místa: seznam + mazání.
- OCM dotaz `compact=false` (jinak chybí OperatorInfo). API `/api/cars/geo-places` GET/POST/DELETE.

## v1.8.17 — Geo: IPv4-only HTTPS, delší timeouty
- Kontejner api má IPv6 bez cesty ven → overpass-api.de „Network is unreachable“; `_IPv4HTTPSConnection` vynucuje IPv4 (Nominatim, Overpass, OCM).
- Overpass timeout 8 → 40 s (dotaz `[timeout:30]`, běží na pozadí); osm.jp vyřazen (neplatný certifikát); pořadí api.de → private.coffee → kumi.

## v1.8.16 — Dohledání místa na pozadí (oprava zmizelých úseků)
- `/api/cars/sessions` odpovídá hned z cache; chybějící místa se dohledávají v úloze na pozadí (`place_pending`), detail dne se obnoví po 20 s (max 3×).
  Dřív zrcadla Overpass (timeouty) držela odpověď > 1 min → prohlížeč ji zahodil a modré úseky zmizely.

## v1.8.15 — Provozovatel nabíječky: zrcadla Overpass + OpenChargeMap
- overpass-api.de/lz4 odmítá IP franty (blocklist), kumi timeoutuje, osm.ch jen CH → seznam zrcadel (private.coffee, osm.jp, kumi, api.de), první s `elements` vyhrává.
- Druhý zdroj OpenChargeMap (`app_settings.ocm_api_key` / `EMS_OCM_API_KEY`): nejbližší POI do 1,5 km, `OperatorInfo.Title`. Auta → „📍 Místa nabíjení“: klíč + „↻ Dohledat znovu“.
- API `/api/cars/geo-settings` (GET/PUT), `/api/cars/geo-retry`.

## v1.8.14 — Místo nabíjení vždy v grafu
- Detail dne: kWh + doba nabíjení (např. „≈ 26 kWh · 43 min“) a místo/provozovatel se vypisují i u úzkých úseků (menším písmem, smí přesahovat šířku úseku).

## v1.8.13 — Místo nabíjení: širší hledání, třetí řádek popisku
- Overpass poloměr 300 → 1 500 m (BMW zaokrouhluje polohu); záznamy bez provozovatele se dohledají znovu (širší poloměr / 1× denně).
- Detail dne: popisek nad úsekem má tři řádky — auto / kWh / „🔌 ČEZ · Unčovice 📍“ (doma „🏠 wb-dave · Kopřivnice“).

## v1.8.12 — Místo nabíjení: obec + provozovatel (OSM)
- `ems/cars/geo.py`: Nominatim reverse (obec) + Overpass `amenity=charging_station` do 300 m (operator/brand/network); cache `geo_cache` (4 des. místa);
  max 3 nové dotazy na požadavek, Nominatim 1/s. `/api/cars/sessions` nese `place`, `operator`, `station_name`, `place_label` („Ionity · Mohelnice“).
- Detail dne: popisek pod autem a kurzorový box ukazují provozovatele a obec místo „mimo dům“; tabulka relací aut má odkaz „📍 Ionity · Mohelnice“.

## v1.8.11 — Detail dne: kWh a místo pod autem, mini mapa u kurzoru
- Pod popiskem auta: „12,3 kWh · 🏠 wb-dave“ / „≈ 26 kWh · 🔌 mimo dům 📍“ (klik na řádek s 📍 otevře mapu).
- Box u kurzoru nad úsekem s GPS obsahuje `MiniMap` (OSM dlaždice 3×3, zoom 15, bez knihoven) s připínáčkem; klik na úsek = velká mapa.

## v1.8.10 — Auto nad každým úsekem v detailu dne
- Detail dne wallboxu: nad každým úsekem popisek „🚘 iX3“ (zelený = wallbox, modrý = nabíjení mimo dům), u běžícího „· nabíjí se“; úzké úseky jen jméno/ikona.

## v1.8.9 — Jednotky v nadpisech správně (kWh, ne KWH)
- Zrušen `text-transform: uppercase` u hlaviček tabulek, titulků grafů, popisků karet a polí (verzálky měnily význam jednotek: kW ≠ KW, b ≠ B). Zůstává jen u značky a názvu role.

## v1.8.8 — Graf testu: legenda, křížový kurzor, SoC packů
- Série: výkon baterie, SoC celkem, SoC baterie 1 / 2 (když měnič hlásí packy), síť a FVE (výchozí skryté); legenda klikem skrývá řady.
- Křížový kurzor: svislá čára, tečky na každé řadě, box u kurzoru (čas, krok, hodnoty). `series` nese `soc1/soc2`.

## v1.8.7 — Test baterie: kroky místo „fází“
- „Fáze“ je vyhrazena pro L1–L3. Test má Kroky 0 Příprava › 1 Předvybití › 2 Nabíjení › 3 Výdrž › 4 Vybíjení › Vyhodnocení / Přerušeno —
  progres pruh (`StepBar`) v dialogu i v banneru dashboardu; popisky v grafu, tabulce, protokolu a e-mailech. Klíče stavů v API beze změny.

## v1.8.6 — Test baterie: dialog na šířku, větší popisky, osa času
- Dialog 98vw; písma grafů 13 px; osa X adaptivní (10 min / 30 min / 1 h / 2 h podle délky) — dřív jen celé hodiny, krátce po startu bez popisků.

## v1.8.5 — Test baterie: živý graf
- `/current` a `/test/{id}` nesou `series` (po minutě: výkon baterie, SoC, síť, FVE), `phase_marks`, `live` (SoC, výkon, energie ve fázi, čas ve fázi).
- Dialog: živé hodnoty, graf výkonu ±kW + SoC (pravá osa) se stínováním fází a značkami snímků, sloupce kWh po 10 % s jmenovitou linkou.

## v1.8.4 — Test baterie: banner v dashboardu + e-maily
- Dashboard: žlutý banner „🧪 Běží test baterie #N · fáze · poslední snímek“ nad schématem.
- Provozní události `battery_test` (spuštěn, fáze 1/2/3, dokončen s výsledkem, PŘERUŠEN s důvodem) → výstrahy + e-mail uživatelům s notifikacemi lokality.

## v1.8.3 — Předkontrola ukazuje strop importu
- Předkontrola testu: výpočet „fáze × 230 V × A × 0,95 = N kW“ + strop exportu.

## v1.8.2 — Jistič 1f / 3f
- `localities.main_breaker_phases` (1|3, default 3); limit importu = fáze × 230 V × A × 0,95; výběr 3×/1× v Lokalitách u EAN.

## v1.8.1 — Hlavní jistič u EAN
- Lokality: pole „Hlavní jistič (A)“ přesunuto do sekce odběrného místa vedle EAN a čísla elektroměru.

## v1.8.0 — 🧪 Test kapacity a kondice baterie (verze 1: automat + zámek + základní UI)
- `ems/battest/`: tabulky `battery_tests`, `battery_test_snapshots`, `battery_test_log`; automat v kolektoru (à 20 s):
  preparing (čtení 43024 → dočasně dno) → discharge0 → charge (snímek po 10 %) → hold → discharge (snímek po 10 %) → done/aborted.
  Energie = ∫battery_power (DC strana) lichoběžníkem ze `samples`. Výsledek: nabito/vybito/dokap, kapacita = E_vyb/(strop−dno), SoH, účinnost, drift packů.
- Zámek řízení: běžící test → plánovač/⏰/spot modul vynechají, fronta povelů odmítne cizí zdroje (povolen test, keepalive, strop exportu, self-heal),
  API ručního povelu vrátí 409. Při konci/přerušení: stop, obnova 43024, uvolnění wallboxu.
- Bezpečnost: ztráta komunikace > 120 s, článek < 2,8 / > 3,65 V, teplota > 50 °C → abort. Hlavní jistič (`localities.main_breaker_a`) → ořez nabíjení.
  Strop exportu má přednost (tick_export_guard). Wallbox při startu omezen na 6 A / 1f.
- Předkontrola: blokátory (jistič nezadán, export limit, komunikace, běžící test), upozornění (43024, wallbox, blokace), odhad délky, doporučený start
  (vybíjení v noci podle západu/východu slunce z lat/lon lokality).
- API `/api/battery-test/{loc}/{defaults|precheck|start|current|list}`, `/test/{id}`, `/test/{id}/abort`. Právo: `control` + UI prvek `ctl:battery_test` (role).
- UI: tlačítko 🧪 v boxu Články baterie a v detailu baterie; dialog s parametry, předkontrolou, průběhem (tabulka snímků), přerušením, historií a výsledkem.
  Lokality: pole „Hlavní jistič A“.

## v1.7.21 — Nabíjení mimo dům z růstu SoC
- `car_sessions`: relace i ze souvislého růstu SoC (≥ 2 %, mezera ≤ 3 h) — auto při DC nabíjení (ČEZ, Ionity) nestreamuje stav; poloha = GPS v době konce.
  Bez měřeného výkonu se uvádí průměr ΔkWh/čas. Překryv se stavovou relací → sloučení.
- `write_values`: duplicitní zprávy streamu (stejná hodnota i čas) se do historie nezapisují.

## v1.7.20 — Správné auto na wallboxu
- `car_view.charging` = jen CHARGINGACTIVE (CHARGINGENDED se starým výkonem 11 kW už není „nabíjí“); výkon jen bez stavu a < 15 min starý.
- Přiřazení k relaci: důkazy jen novější než start relace − 15 min; rostoucí SoC od startu +5; pouhé „přiřazený wallbox“ nepřepisuje dřívější volbu.
- `/ev/state` nese `car_vin/car_name` z otevřené relace → dashboard ho bere jako zdroj pravdy.

## v1.7.19 — Oprava /api/cars/sessions a /month (500)
- `car_sessions`: `$3::timestamptz - interval` (asyncpg jinak odvodil interval) — padal i detail dne (relace aut) a měsíční bilance.

## v1.7.18 — Měsíční bilance aut
- `/api/cars/month?month=YYYY-MM`: per auto nabito kWh (wallbox z měřiče + jinde ≈ ΔSoC×kap.), ujeto km (tachometr), kWh/100 km.
- Karta vozu v panelu wallboxu: „📆 listopad 2026: nabito 123 kWh (doma 110 · jinde ≈ 13) · ujeto 456 km · 27,0 kWh/100 km“ za zvolený měsíc.

## v1.7.17 — Jeden box u kurzoru v detailu dne
- Sloučen hover úseku a křížový kurzor: vždy čas + kW z křivky, auto, úsek wallboxu / nabíjení mimo wallbox, poloha; box vedle kurzoru, ne pod ním.

## v1.7.16 — Křížový kurzor v detailu dne wallboxu
- Svislá čára + tečka na křivce, box u kurzoru: čas, kW, fáze/A, auto (🚘), úsek nabíjení (kWh, max kW).

## v1.7.15 — Auto se k relaci wallboxu ukládá v reálném čase
- `ev_sessions.car_vin/car_name`: kolektor při každém tiku přiřadí otevřené relaci auto podle CarData (nabíjí 4 · zapojeno 3 · přiřazený wallbox 1 · odpojeno −10),
  stejná logika jako dashboard; přepisuje se, dokud relace běží. `/ev/day` vrací `car_name` u úseků; UI bere auto z relace, fallback překryv s CarData.

## v1.7.14 — Které auto nabíjelo
- Panel wallboxu: sloupec „Auto“ v úsecích dne i v měsíční historii relací + v hoveru; určeno překryvem s relací auta z CarData.

## v1.7.13 — Poloha nabíjení v detailu dne
- API `/api/cars/sessions?locality_id&date|month`: relace nabíjení auta odvozené z CarData (CHARGINGACTIVE → konec, SoC od→do, ≈kWh, max kW, GPS).
- Detail dne wallboxu: modré úseky = nabíjení auta kdekoli (i Ionity), zelené = wallbox; hover ukáže údaje + „📍 klikni pro mapu“;
  klik otevře mapu (OSM embed + Google Maps). Tabulka relací aut s odkazem na mapu.

## v1.7.12 — REST kontejner s nestreamovatelnými klíči
- `REST_EXTRA_KEYS` (historie nabíjení sessionsList, method, phaseNumber, lastChargingReason/Result, timeToFullyCharged, acAmpere/acVoltage)
  se přidávají do kontejneru telematicData; kontejner se znovu vytvoří, když se změní seznam (`car_accounts.container_keys`).

## v1.7.11 — Příprava na historii nabíjení z auta
- JSON hodnoty CarData se ukládají celé (do 60 kB; dřív ořez 500 zn.) — kvůli `charging.history.sessionsList`.
- Seznam klíčů pro stream: + sessionsList, charging.method, phaseNumber.

## v1.7.10 — Nabito / kapacita
- Box auta i karta: „105 / 108 kWh“ (aktuální energie v baterii / využitelná kapacita).

## v1.7.9 — Vlastní uzel auta (bez překryvů)
- `CarNode`: ikona + zástrčka vlevo, texty zarovnané vlevo ve sloupci; kabel od wallboxu po levém okraji do konektoru. Desktop: dvě auta 140 px široká.

## v1.7.8 — Popis km u aut
- Box auta: řádek „ujeto dnes / celkem“ a pod ním „0 / 2 222 km“ (sub3 v kompaktním FlowNode); boxy vyšší (desktop 78, mobil 110).

## v1.7.7 — Pauza u zapojeného auta
- Dashboard + karta vozu: kabel zapojen a nenabíjí → žlutý ⏸ kroužek nad zástrčkou, text „⏸ pauza“; při nabíjení ⚡ a blikání.

## v1.7.6 — Tlustší hrany, km u aut
- Dashboard: neaktivní přerušované hrany 3× tlustší (3.6 px, opacity 0.6).
- Auta v dashboardu i na kartě: „dnes N km · celkem N km“ (z historie `travelledDistance`, start dne Europe/Prague). Boxy aut vyšší.
- Teploty (venkovní/vnitřní) BMW CarData zákaznické API nenabízí (ověřeno v katalogu 1. 11. 2026).

## v1.7.5 — Který vůz je na wallboxu + kabel do zástrčky
- Dashboard: vůz u wallboxu se vybírá skórem (BMW nabíjí 4 · CONNECTED 3 · přiřazený wallbox 1 · DISCONNECTED −10); remíza bez důkazu → žádný.
  Jen vybraný vůz má zelený kabel a zástrčku; bliká jen při nabíjení. Kabel vede od wallboxu přímo do konektoru v autě.
- nginx (web): `resolver 127.0.0.11` + proxy_pass přes proměnnou — web přežije novou IP kontejneru api bez restartu.

## v1.7.4 — CarData: prázdné hodnoty a stav nabíjení
- `write_values` ignoruje položky s `value: null` / INVALID / -NA- (REST je vrací a přemazávaly poslední platnou hodnotu).
- `charging` = `CHARGINGACTIVE` (BMW hlásí `NOCHARGING`, které dřívější test bral jako nabíjení).

## v1.7.3 — Propoj wallbox ↔ auto
- Dashboard: zapojení vozu se bere primárně z WALLBOXU (go-e `car_state` ≠ idle) — tlustý zelený propoj wallbox→auto + zástrčka, bez blikání;
  blikat začne až při nabíjení. Vůz se k wallboxu páruje přes přiřazený wallbox, jinak jediný vůz lokality, jinak BMW CONNECTED.
- CarData: zapojení kabelu padá na 6 variant deskriptorů (chargingPort.status/combinedStatus/statusClearText/connectorStatus/anyPosition.isPlugged/dcStatus).

## v1.7.2 — Zástrčka u auta
- Dashboard i karty vozů: při `chargingPort.status = CONNECTED` je u ikony auta zasunutá zelená zástrčka s kabelem, bliká (při nabíjení rychleji, s ⚡).

## v1.7.1 — Auta v dashboardu + ověřené klíče CarData
- Dashboard: pod uzlem Wallbox podboxy vozů (🚘 název, SoC %, kWh v baterii, ⚡/🔌); klik otevře panel wallboxu. Max 2 vozy.
- BMW CarData: výchozí mapování opraveno podle oficiálního katalogu (zástrčka = `vehicle.body.chargingPort.status`,
  cíl = `vehicle.powertrain.electric.battery.stateOfCharge.target`, výkon nabíjení je ve W → převod na kW).
  Nové role: zbývající čas, energie do plna, AC limit v autě, SoH. `car_view` vrací `kwh_now`.
- Auta: panel „📡 Klíče pro CarData Stream“ — 14 doporučených deskriptorů s důvodem, tlačítko kopírovat; popisky rolí z API.

# 📦 EMSBOX — připojení a konfigurace (přehled)

**Co to je:** edge krabička (Raspberry Pi 4) u klienta — čte zařízení lokálně, data syncuje na
teraems, vykonává povely z fronty. Při výpadku internetu ukládá do lokálního bufferu (SQLite)
a po obnově vše dohraje.

## v1.7.0 — 🚘 Auta: BMW CarData (zákaznické API dle EU Data Act). Modul `ems/cars/`: účty (Client ID z My BMW; **Device Code Flow s PKCE** — TERA ukáže odkaz + kód, uživatel potvrdí BMW ID; access/id token 1 h, refresh 14 dní, obnova automaticky v kolektoru), REST `api-cardata.bmwgroup.com` (x-version v1; mappings, basicData, telematicData přes container; rozpočet 45/den z 50, reset půlnoc UTC) 1× za 40 min, **MQTT stream** `customer.streaming-cardata.bmwgroup.com:9000` TLS MQTT5 (user gcid, heslo id_token, topic `gcid/+`, jeden stream na účet, repřipojení po 45 min). Tabulky `car_accounts`, `car_vehicles` (VIN → lokalita, wallbox, kapacita, key_map), `car_state` (poslední hodnota každého deskriptoru), `car_history` (hypertable). Role → deskriptor mapování konfigurovatelné (výchozí podle integrací komunity: SoC `vehicle.drivetrain.batteryManagement.header`, kapacita `…maxEnergy`, stav nabíjení `…electricEngine.charging.status`, výkon `vehicle.powertrain.electric.battery.charging.power`, poloha `…navigation.currentLocation.latitude/longitude` …) — stránka ukáže všechny přijaté klíče a admin doladí. UI: Zařízení → **🚘 Auta** (`page:cars`; účty + připojení + vozidla + mapování), karta vozu (SoC, dojezd, nabíjí/zapojeno, cíl SoC, **kWh do cíle** = (cíl − SoC) × kapacita → vstup pro plánovač v kroku 5, km, poloha) i jako sekce 🚘 Auta v panelu wallboxu. Závislost `paho-mqtt` (pyproject all). Tokeny jsou v DB v otevřené podobě (interní síť). Nasazení: franta (build api+collector+web — nová závislost).

## v1.6.11 — (1) graf wallboxu: hodnota kWh nad KAŽDÝM sloupečkem relace; když se vedle sebe nevejdou, popisky jdou schodovitě nad sebou s tenkou vodicí čárkou ke svému sloupečku, vždy centrované na něj; celkový součet dne nad nimi. (2) Konzole boxu: když `nsenter` do hosta selže (po restartu kontejneru bez `--pid host`/capability), agent spadne do shellu kontejneru místo okamžitého konce session (1. 11. ráno: shell končil za 250 ms). (3) `modules_for_box` vrací `locality_id` → relace wallboxu za boxem mají správný podíl síť/FVE. Nasazení: franta (api + web) + ⬆ box.

## v1.6.10 — wallbox přes EMSBOX. Čtení i povely už jely ze sdíleného kódu (box staví adaptér stejnou továrnou a vykonává `ev_set`/`ev_release` přes `dispatch_command`); doplněno, co dělal jen serverový kolektor: ingest telemetrie z boxu u modulů `goe_charger` sestaví z `ev_*` metrik snapshot → `ev_telemetry` + edge detektor relací (`on_snapshot`), a výsledek povelu z boxu nastaví stav modulu `ev_set` s cílem (adaptér nově vrací `target` ve výsledku `set_target`). Rozdíl proti serveru: box čte à 30 s i při nabíjení (jeho poll smyčka je pevná) — regulace pod jistič (krok 4) půjde na boxu v 30s krocích; fail-safe (frc=0 při ztrátě spojení/vypnutí) běží na boxu lokálně. Přepnutí: Moduly → wallbox → „Čte: EMSBOX …" → uložit (do ~5 min si box stáhne konfiguraci; vyžaduje box v1.6.10 — ⬆ z fleetu). Nasazení: franta + ⬆ box.

## v1.6.9 — detail každého uzlu schématu + opravy. (1) Oprava: `/ev/month` padal na `$2 - interval` (asyncpg neuměl odvodit typ parametru → graf wallboxu bez kWh) → explicitní `::timestamptz`. (2) Posuvník proudu: kolečko 36 px (3×), tlustší dráha. (3) Klik na KAŽDÝ uzel schématu otevře detail se souvisejícími hodnotami a odkazy na nastavení: ☀️ FVE (výkon, dnes, plán 3 dny, oblačnost → Lokality), 🗼 Distribuce (odběr/dodávka dnes + Kč, spot teď, strop exportu TERA i měniče, režim ceny → ceník/SPOT pravidla), 🏠 Dům (dopočet vs měnič, dnes), 🔋 Baterie (SoC celkem i per pack, výkon, kapacita, podlaha SoC, noční rezerva, akce plánovače + **ruční ovládání baterie ⚡/🔻 je přesunuté sem** — pod schématem už není), 🌀 TČ (stav, teploty, energie dnes → stránka TČ), 🔌 Záloha, 🔌 spotřebiče (stav, příkon z eWeLinku, poslední rozhodnutí, role spirály → Řízení). Nasazení: franta (api + web).

## v1.6.8 — wallbox: úseky nabíjení + detail dne. Zjištění 1. 11.: relace (= připojení kabelu) běžela přes půlnoc, graf ji přiřazoval dni začátku; go-e `pnp` hlásí 0 i při 3f (fáze nově z proudů > 0,5 A, v adaptéru i zpětně v dotazech); „z FVE" v noci = z domácí baterie (přejmenováno „z FVE/baterie"; battery HOLD při nabíjení auta přijde v kroku 5). Nově `charging_runs()` z ev_telemetry: souvislé úseky car=2 s výkonem > 100 W (mezera > 90 s / pauza / půlnoc = nový úsek), kWh = Σ P·Δt, Ø/max kW, fáze; rozdělené pražskou půlnocí. API `/ev/month?month=` (dny z čítače + úseky) a `/ev/day?date=` (průběh po minutě, úseky, relace zasahující do dne). Panel: tenké sloupečky = úseky nabíjení (každý od nuly, hodnota vždy nad sloupečkem, tooltip čas·kWh·fáze); **klik na den** → detail dne (křivka výkonu 0–24 h s podbarvenými úseky, tabulka úseků od–do/trvání/kWh/Ø/max/fáze, relace zasahující do dne). Nasazení: franta (api + web + collector kvůli fázím).

## v1.6.7 — detail wallboxu na celou šířku prohlížeče; měsíční graf: světlý široký sloupec = celkem za den, uvnitř tenké sloupečky vedle sebe = jednotlivé relace, každá od nuly (tooltip s časem začátku a kWh; hodnota nad sloupečkem, když je místo). Jen web.

## v1.6.6 — oprava: denní kWh wallboxu připsané o den dřív (`time_bucket` s TZ vrací pražskou půlnoc = 23:00 UTC, `.date()` bez převodu dalo předchozí den) → datum se převádí do Europe/Prague. Jen api.

## v1.6.5 — horní menu + posuvník proudu. Menu (desktop): sekce se rozbaluje **jen najetím myší**, odjetím zmizí (prodleva 220 ms + neviditelný můstek pod tlačítkem, aby mezera mezi tlačítkem a podmenu hover nezavřela); klik na název sekce už podmenu nepřepíná — otevře první stránku sekce (Přehled → Dashboard, Řízení → Řízení, Zařízení → EMSBOXy, Správa → Uživatelé). Ikony konzistentně u KAŽDÉ položky (📊 Dashboard, 🌀 TČ, 🎛 Řízení, ⚡ SPOT, 🔌 eWeLink, 📦 EMSBOXy, 🧩 Moduly, 📍 Lokality, 👥 Uživatelé, 📚 Datová diagnostika; účet: 🧭 Průvodce, 🎨 Vzhled, 🔑 Heslo, 🚪 Odhlásit) v jednotném sloupci (`.navico`). Wallbox: volba proudu posuvníkem 6…ama A po 1 A s živým přepočtem na kW podle zvolených fází (1f ×230 V, 3f/auto ×690 V). Jen web.

## v1.6.4 — dashboard/wallbox UI dle zpětné vazby 1. 11. (1) Záloha (backup) má ve schématu hranu dům → záloha s výkonem jako ostatní uzly. (2) Všechny hrany (TČ, spotřebiče, záloha, wallbox) se kreslí PŘED uzly → elektrony tečou vždy pod boxy, nikdy přes ně; wallbox na desktopu obchází zálohu zleva. (3) Uzel Dům je elipsa (`FlowNode shape="ellipse"`). (4) Panel wallboxu: „Nabito po dnech" = celý kalendářní měsíc, ◀ ▶ po měsících, sloupec/den = celková energie (z čítače eto, živě z ev_telemetry — i dnešek), uvnitř dílky = jednotlivé relace začínající ten den (barevně, kWh v dílku), kWh nad sloupcem, osa X den 1…N, osa Y kWh s mřížkou; dny bez dat = nula. API `?month=YYYY-MM` pro `/ev/daily` (live z telemetrie) i `/ev/sessions`. (5) Řízení: proud a fáze se předvyplní AKTUÁLNÍ hodnotou (cíl EMS, jinak to, co je na nabíječce), ne výchozí. (6) Stav auta: go-e `car=4` („Complete") neznamená plnou baterii, jen „auto připojeno a neodebírá" (plné / auto nežádá / pauza) → popisek „🔌 připojeno · nenabíjí"; `car=3` → „🔌 připojeno · čeká na auto". Nasazení: franta (api + web).

## v1.6.3 — wallbox na dashboardu (část kroku 5 předsunuta). Schéma toku: uzel 🚗 Wallbox (desktop pod domem vedle zálohy, mobil pod spotřebiči; hrana dům → wallbox s výkonem, modrá při nabíjení; v boxu stav auta, výkon, kWh relace, fáze). Klik na uzel → panel: živý stav (výkon, proud nastavený/povolený, relace, celkem, modelStatus česky, teplota), **řízení** (jen s právem control: proud + fáze → ⚡ Nabíjet, ⏸ Pauza, ↺ Uvolnit), **nabito po dnech** (14 dní, z ev_daily), **historie relací** (od/do, doba nabíjení, kWh, max kW, fáze, ze sítě / z FVE, Kč, důvod konce); admin má odkazy ⚙ nastavení modulu a 🔬 diagnostika. Sdílená komponenta `components/EvPanel.jsx` (EvControl používá i karta v Ovládání). Nasazení: franta (jen web + api).

## v1.6.2 — wallbox krok 3/6: řízení. Povely fronty pro adaptér goe_charger: `ev_set {amp 6–32, psm 0/1/2, frc 0/1/2, dwo Wh|null, force}` a `ev_release {permanent}`; validace v API, audit jako u měniče, stav modulu `ev_set` nese aktuální cíl. Adaptér drží **cíl EMS** a při každém pollu ho srovnává se skutečností (`_reconcile_target`): zapisuje jen rozdíly, `amp`/`psm` min. 60 s od sebe (flash), **psm hystereze 10 min** (odložené přepnutí se dotáhne v dalším pollu), `frc` hned; `force=True` = havarijní snížení bez rate-limitu (pro jistič, krok 4). Při prvním cíli převzetí řízení `fup=false&lmo=3`. Ořez cíle: amp ≤ `amp_1f_max` při 1f (default 16 — la1 neověřeno s autem) / `amp_3f_max` (32) / `ama`. **Fail-safe**: `close()` (shutdown, odpojení modulu) → `frc=0`; výpadek spojení > 5 min → po obnově `frc=0` a cíl zahozen; restart nabíječky (`rbt` klesl) → cache zápisů smazána a cíl + takeover znovu aplikován. Ovládání: karta „🚗 Wallbox" (vis `ctl:ev`): stav auta, výkon, relace, modelStatus česky, varování acu < amp; s právem control: proud + fáze → ⚡ Nabíjet, ⏸ Pauza, ↺ Uvolnit. Moduly: pole Max A při 1f / 3f. Nasazení: franta; pak v Správa → Vzhled zapnout `ctl:ev`.

## v1.6.1 — wallbox krok 2/6: DB + diagnostika. `ev_telemetry` hypertable (každý snapshot adaptéru: car, alw, amp/ama/acu, psm, frc, lmo, modelStatus, err, U/I/P po fázích, power_w, eto, wh, trx, pnp, teplota, uptime), `ev_sessions` — edge detektor na `car` (1→2/3/4 = relace začíná, →1 = konec; adopce otevřené relace po restartu, osiřelá se uzavře; akumuluje doba nabíjení, max výkon, max fází, wh, rozdělení energie síť/FVE podle okamžitého importu lokality a cena = síťová část × efektivní cena importu z ceníku), `ev_daily` continuous aggregate z `eto` (delta/den, reset čítače ošetřen). API `/api/localities/{id}/ev/{state,sessions,daily,series}`, `/api/admin/modules/{id}/ev-timeline` (jen hrany modelStatus/car/frc/psm/amp/err). Diagnostika modulu (🔬) u go-e ukazuje timeline stavu s českým popisem modelStatus a zvýrazněním acu < amp. Nasazení: franta. Další: test s autem (§7 briefu), pak krok 3 (řízení).

## v1.6.0 — wallbox go-e Charger CORE: adaptér `goe_charger` (krok 1/6 sekvence GOE-ADAPTER-BRIEF §10). HTTP API v2 lokálně (`/api/status?filter=` 17 klíčů: car, alw, acu, amp, ama, psm, frc, lmo, modelStatus, err, nrg[16], eto, wh, trx, pnp, tma, rbt — `cbl` ve filtru dává na FW 60.4 HTTP 400, limit kabelu je v `acu`), stdlib urllib — stejný kód v kolektoru i EMSBOXu (`build_adapter`). Poll 30 s, při nabíjení (car=2) 10 s. Metriky `ev_*` (výkon z nrg[11], proudy/napětí po fázích, relace kWh, celkem kWh, stav auta, amp nastavený/povolený (acu), režim fází, frc, aktivní fáze, modelStatus, chyba, teplota, limit kabelu) + stavy `car_state`/`model_status` česky. Detekce restartu nabíječky (rbt klesl → `rebooted`, re-apply v kroku 3). Zápisová vrstva v adaptéru připravena (`set_values`: jen při změně, amp/psm min. 60 s od sebe kvůli flash; force pro havarijní snížení) — povely přes frontu přijdou v kroku 3. Nový typ zařízení `ev_charger` 🚗 + model „go-e Charger CORE / PRO" ve formuláři modulu (host, port). Katalog metrik: skupina 🚗 Wallbox. Nasazení: franta; po nasazení přidat modul (typ Wallbox, go-e, host 192.168.7.216, lokalita 1).

## v1.5.3 — UVR16x2 přes CMI: rozšířené čtení (read-only; rozhodnutí 28. 10.: do UVR se nezapisuje, práh čerpadla se mění na displeji regulátoru). Z `planovani logiky.tdw` + displeje: fyzicky je zapojené jen čerpadlo AKU1↔2 (svorka A6 = O6), řídí ho funkce F6 s čidlem AKU1 střed, práh 71 °C (na displeji; .tdw od instalatéra je zastaralý), hystereze 1 K; viz UVR-TAPPS2-BRIEF. Adaptér `uvr_cmi`: sloty à 60 s zarovnané na celé minuty (dřív drift → vynechaná minuta každých ~70 min) se střídají I · O: čidla + digitální vstupy I10/I12 (`uvr_d10/12`, Jablotron — nezapojeno) à 2 min, výstupy O1–O9 (`uvr_o1..9`, alias `aku_pump` = params.outputs, default O6) à 2 min; tolerantní JSON parser (CMI u prázdných seznamů vrací čárku před `]`). Metriky v katalogu UI. Žádné nové povely, pravidla ani karty. Nasazení: franta.

## v1.5.1 — podlaha tmavého dne + historie predikcí. Zjištění 27. 10.: Open-Meteo při 100 % oblačnosti hlásí GHI ~20 W/m² a model z toho poctivě dá 4 kWh (29. 10.), skutečnost pod mlhou je 1,5–5× vyšší (same-day OM 3,6 → 18,1 kWh; 15,4 → 25,1; 24,9 → 36,8; 31,6 → 57; nad ~32 kWh sedí ±; nejnižší reálný den sezóny 18,1 kWh). Forecast.Solar má vlastní podlahu (~27 kWh), proto DNES/ZÍTRA (průměr) fungovaly a POZÍTŘÍ (jen OM) ne. (1) `pv_model.apply_dark_floor`: denní součet OM D (lokální den) → D′ = max(D, slope·D + offset), hodinová křivka škálovaná D′/D; výchozí slope 0,5, offset auto 0,32 kWh/kWp (pilot ~16 kWh) — kalibrováno na všech bodech výše (3,6→17,8; 15,4→23,7; 34,4→33,2). Korigované OM vstupuje i do `avg`; FS beze změny; `pv_w_raw` nese původní hodnotu. (2) Lokality → „🌫 Podlaha tmavého dne“: zapnuto/slope/offset (prázdné = auto), tabulka OM vs. po korekci pro 3 dny, Uložit a přepočítat. API GET/PUT `/api/forecast/{id}/dark-floor`. (3) FVE box a Stat „Plán FVE“: korigovaný den má značku ≈ (tooltip s původní hodnotou OM); `pv_forecast_days` nese corrected/om_raw_kwh/om_corr_kwh. (4) Historie fetchů: PK pv_forecast/weather_forecast rozšířen o fetched_at (migrace v ensure_schema idempotentní; dřív upsert přepisoval → pro každý den zůstala jen poslední předpověď), retence 180 dní (`purge_history` po každém refreshi; 8 fetchů/den × 3 zdroje × 72 h ≈ 100k řádků/60 dní) — za pár týdnů půjde kalibrovat z 1,5denního horizontu. Nasazení: franta; pozítří se přepočítá při příštím ticku (≤ 3 h) nebo Lokality → Uložit a přepočítat.

## v1.5.0 — predikce na pozítří. Open-Meteo se stahuje na 72 h (forecast_days 4), oblačnost pro 3 dny; Forecast.Solar dává jen 2 dny → pozítří jede jen z Open-Meteo modelu (bez pásma). pv_forecast_days_kwh už pozítří uměl (≥ 20 hodinových bodů). FVE box ve schématu má 4 sloupce DNES · ZÍTRA · POZÍTŘÍ · TEĎ, hlavičky se zkráceným dnem v týdnu a datem („DNES út 27.10.“); desktop box 280 px. Nasazení: franta; pozítří se objeví po příštím přepočtu predikce (max 3 h, nebo Lokality → Přepočítat predikci).

## v1.4.3 — Souhrn lokality: nová řada „Záloha (backup výstup měniče)“ (backup_load_power, tyrkysová; legendou lze skrýt). Zobrazí se, jakmile box po ⬆ 1.4.0 posílá backup metriky. Jen web.

## v1.4.2 — FVE box: jednotná barevná logika — MODRÁ = predikce/plán (plán dnes i zítra, stejný font/velikost), ZELENÁ = skutečnost (vyrobeno dnes, výkon teď); hlavičky sloupců neutrálně šedé, popisky „plán / vyrobeno / výkon“ nad hodnotami. Jen web.

## v1.4.1 — FVE box ve schématu přestavěn do tří sloupců: DNES (slunce/mrak podle oblačnosti, slovně, plán kWh, vyrobeno kWh zeleně) · ZÍTRA (slunce/mrak, slovně, plán kWh modře) · TEĎ (znak FVE, výkon kW zeleně). Barevné hlavičky sloupců (jantar/modrá/zelená), dělicí linky; desktop box 240×94, mobil 185×128. Audit tooltip zůstává na výkonu. Jen web.

## v1.4.0 — tři položky ze zásobníku. (1) Zúčtování: pod tabulkou rozpis ceny „ze sítě = spot + přirážka X + distribuce VT/NT Y + poplatky Z Kč/MWh; do sítě = spot − provize; bez DPH“ s jantarovým upozorněním, když distribuce/poplatky nejsou v sazebníku vyplněné (cena je pak jen spot + přirážka); pevný sazebník vypíše VT/NT/prodej. (2) Hlídač zařízení (collector tick_device_watchdog): zařízení bez platného čtení > 15 min → událost kind `device` + e-mail; u Stiebel ISG diagnóza z HTTP sondy webu ISG — „Není připojen kabel CAN“ (postup: restart ISG → kabel X1.18/19 → restart WPM; 27. 10. stačil restart ISG), „web běží, 502 odmítá“ (Modbus v nastavení), „nedostupné po síti“; návrat → „opět online“ s délkou výpadku. Adaptér Stiebel nese last_ok/last_error. (3) Backup Solisu: metriky backup_load_power (33148), backup_voltage/current_l1–3 (33153–33158; U/I 1×/min), audit katalog, skupina Technické; aggregate_now vrací backup_w; schéma toku ukáže uzel „Záloha (backup)“ jen při zátěži > 50 W; tick_island: síťová napětí < 50 V a backup > 180 V → událost `island` „Ostrovní režim“ (+ „Síť obnovena“ s dobou). Nasazení: franta + ⬆ box (adaptér Solis).

## v1.3.1 — graf MPPT: vlastní řádek období (6 h … 30 dní, výchozí 24 h) a posun ◀ ▶ / „teď“ jako u ostatních grafů (dřív přebíral okno z grafu modulu). Jen web.

## v1.3.0 — EMSBOX bez RTC: ochrana proti špatnému času po výpadku proudu. Incident 25. 10.: výpadek 3:02–6:08, RPi naběhlo s časem 3:02 (fake-hwclock), vzorky 6:08–13:14 zapsány jako 3:02–10:00 (−3 h 06), po NTP skok. Agent (emsbox/agent/clock.py): (1) stav kernelových hodin přes adjtimex STA_UNSYNC + drift vůči serveru (heartbeat vrací server_time); dokud hodiny „nevěří“ (kernel unsync bez potvrzení serverem, nebo drift > 60 s), telemetrie se NEodesílá, čeká v bufferu; (2) každý vzorek nese monotonic čas, boot_id a příznak synced; při odeslání se ts přepočítá ts = now − (mono_now − mono_sample), pokud se wall−mono vztah od pořízení posunul o > 5 s (skok NTP) a boot_id sedí; (3) vzorky z doby před rebootem s nesynchronizovanými hodinami se zahodí (čas neopravitelný). Heartbeat nese clock_synced. Buffer SQLite: sloupce mono, boot_id, synced (ALTER idempotentní). Oprava dnešních dat: SQL posun v deploy bloku. Nasazení: franta + ⬆ box.

## v1.2.3 — druhá vrstva incidentu s bufferem: nginx před API má výchozí `client_max_body_size 1m`; dávka 1000 řádků × ~60 veličin ≈ 2 MB → 413 ještě před API (proto se po 1.2.2 buffer nehnul, dokud si box nestáhl config s dávkou 40 ř.). Nyní 16m + proxy_read_timeout 60 s. Nasazení: franta (web). Kontrola: fleet → buffer klesá, 🔎 detail → epizoda bufferování.

## v1.2.2 — HOTFIX dohrávání bufferu EMSBOXu. Incident 25. 10.: po výpadku od 3:01 box 11 h hlásil heartbeat, ale ingest stál (buffer 959 ř.). Příčina: dávka z bufferu = až 1000 řádků × ~60 veličin = 60 000 INSERT … NOT EXISTS po jednom v jedné transakci → > 25 s (timeout agenta) → agent dávku opakoval donekonečna (nejnovější napřed = stále tatáž). Oprava: (1) insert_rows = jeden hromadný INSERT … SELECT FROM unnest() s anti-joinem (DISTINCT ON proti duplicitám v dávce) — zlomek sekundy; (2) server v configu boxu posílá max_batch_rows = 40 (BOX_BATCH_ROWS; agent si ho vezme při příštím config pollu, bez update), server dál přijme až 1000. Nasazení: franta (api); box netřeba — buffer se po nasazení dohraje sám (sync každé 2 s, 1 dávka/s).

## v1.2.1 — fix OTE fallback při změně času: 25. 10. (25 h) vrátilo OTE 100 bodů a krok 1440/100 = 14 min rozhodil mřížku (91 slotů, poslední 22:06). Krok je vždy 15 min (60 u hodinových dat), sloty se skládají v UTC od lokální půlnoci (100 / 92 / 96 slotů vyjde správně). Prázdný `dataLine` (zítřek před 13:00) = info, ne warning. Nasazení: franta (collector) + smazat dnešní chybné sloty (SQL v deploy bloku), collector je hned stáhne znovu.

## v1.2.0 — spot: záložní zdroj OTE + šetrnější dotazování. Incident 25. 10.: spotovaelektrina.cz vracela IP franty (217.66.185.174, sdílená s napadenou kamerou → botnet listy) HTTP 200 s prázdnými poli; z jiné IP data šla → tichý blok IP. (1) Fallback: oficiální OTE denní trh (`@@chart-data?report_date=`, EUR/MWh × kurz ČNB z pricing.fx, 15min i hodinové body) pro dnešek a zítřek, když primární zdroj nic nevrátí; aktuální cena se při výpadku zdroje bere ze slotu v DB. (2) Sloty se stahují každých 30 min (dřív 3 dotazy / 5 min), hned jen když chybí dnešek / po 13. h zítřek; slušný User-Agent. Pokud OTE vrátí jinou strukturu, log vypíše prvních 300 znaků. Nasazení: franta (collector).

## v1.1.0 — 📚 Datová diagnostika portálu (Správa → nová položka; stránka page:datadiag v právech rolí, admin). Velikost DB / samples / 15min agregátu, komprese před→po, řádků za 24 h, rozsah surových dat, agregátu a spotu; retence a komprese: stav politiky (poslední běh, výsledek, další start, pravidlo), nejstarší surový chunk s kontrolou „odpovídá retenci 3 měsíce“ / ⚠ neproběhla, seznam chunků; tabulka úloh TimescaleDB (komprese, retence, obnova agregátu); zařízení s posledním vzorkem a řádky/24 h (červeně bez dat > 10 min; kde čte — box/server); řádky za 24 h po veličinách; největší tabulky. GET /api/admin/data-diag (admin), ems/datadiag. Nasazení: franta.

## v1.0.1 — grafy z 15min agregátu: history a aggregate (karty zařízení, Souhrn lokality, MPPT, Články) čtou ze `samples_15m`, když je koš grafu ≥ 15 min (okna 3 dny a delší) nebo když okno sahá dál než 80 dní zpět (surová data mají retenci 3 měsíce) — historie grafů se tedy retencí neztrácí; kratší okna dál z surových 10–30s vzorků. Nasazení: franta (spolu s 1.0.0 — migrace SQL pořád platí).

## v1.0.0 — DB: komprese + 15min continuous aggregate (samples 4,5 GB / 5 měsíců, ~170 k řádků/den, chunky 7 dní, Timescale 2.27). Migrace `infra/timescaledb/migrate_1_0.sql` (idempotentní, spouští se ručně před nasazením api): (1) continuous aggregate `samples_15m` (bucket, device_id, metric, avg/min/max/n) — mřížka od epochy 9:00:00–9:14:59 = spotové sloty OTE; realtime okraj; refresh policy každých 15 min s oknem 14 dní zpět (data dohraná z bufferu EMSBOXu); jednorázové dopočítání od 2026-05-01. (2) Komprese surových `samples` starších 14 dní (segmentby device_id, metric; orderby time DESC; beze ztráty dat, očekávání ~10×; politika běží na pozadí). (3) Retence surových `samples` 3 měsíce (= aktuální + 2 celé měsíce; po chuncích 7 dní) — rozhodnutí Davida 23. 10.: starší forenzní detail není potřeba; `samples_15m` se nemaže. Grafy zařízení s posunem > 3 měsíce zpět budou prázdné, zúčtování historii drží. Zúčtování (měsíce, dny, výroba z energy_today, spotřeba, baterie) čte ze `samples_15m` (n = pokrytí slotu). Nasazení: franta — nejdřív migrace SQL, pak build.

## v0.99.0 — zúčtování po 15 minutách + jednotkové ceny z reálně odebraných kWh. (1) Energie sítě i ceny se počítají z 15min košů (dřív hodinové: v rámci hodiny se odběr a dodávka vzájemně odečítaly → obojí podhodnoceno; 15 min = zúčtovací interval distributora i granularita spotu, spot se váže přímo na slot, ne hodinový průměr). Platí pro měsíce, dny i souhrn (billing/db: _Q15_GRID_SPOT_SQL, _GRID_SQL na 15 min). (2) Nové sloupce tabulky zúčtování „Ø Kč/kWh odběr“ a „Ø Kč/kWh dodávka“ = vážený průměr jen z kWh, které se v daném slotu opravdu odebraly/dodaly: tučně dle sazebníku lokality (spot + přirážka + distribuce VT/NT + poplatky; prodej spot − provize), šedě jen holý spot. Per den, měsíc i celkem za období (unit_import_czk/unit_import_spot/unit_export_czk/unit_export_spot v API; měsíce navíc import_spot_czk/export_spot_czk). Nasazení: franta.

## v0.98.3 — denní kontrola článků: upozornění (e-mail/výstraha) i tabulka výsledku uvádějí ČÍSLA ČLÁNKŮ s modulem/pozicí („nejnižší článek 15 (modul 1, poz. 15) 3,041 V, nejvyšší článek 162 (modul 11, poz. 12) 3,288 V“) a čas v lokálním čase (dříve UTC). pack_series čte navíc nmin/nmax/článků-na-modul. Konfigurační hodnoty zaokrouhleny (REAL → 3.2000000476 artefakt v UI). Nasazení: franta.

## v0.98.2 — žebříček článků: explicitní ::int v make_interval (asyncpg neumí odvodit typ `$3 + $4`), a UI už chybu/prázdný výsledek nemlčí — vypíše „Žebříček článků: chyba — …“ resp. „v tomto okně nejsou data“. Nasazení: franta.

## v0.98.1 — fix: žebříček článků se nezobrazoval — SQL v cell_ranking sčítalo textové parametry (`($3 + $4) || ' minutes'` → operator text + text neexistuje → 500). Nově make_interval(mins => int). Poznámka: hodnota BMS +13 (34358/34383) drží 14,0 / 15,5 A ve dvou dnech beze změny → nejspíš limit/konstanta, ne okamžitý proud — v tabulce označeno jako nejisté. Nasazení: franta.

## v0.98.0 — 🔋 žebříček nejslabších článků. Blok Články: pod tabulkou „Nejslabší články za <okno>“ per baterie — top 10 článků podle toho, kolik minut je BMS hlásil jako článek s NEJNIŽŠÍM napětím (vzorek 1×/min), u každého modul/pozice, nejnižší dosažené napětí a největší rozptyl packu v těch chvílích; rozbalovací „nejvyšší články (omezují nabíjení)“ = totéž pro článek s nejvyšším napětím. Okno sdílí s grafem (6 h … 30 dní, ◀ ▶). Kritérium: četnost výskytu jako min článek (slabý článek omezuje vybíjení a dosahuje minima nejčastěji); vedle toho napětí a Δ, aby šlo odlišit článek „často, ale o 5 mV“ od „zřídka, ale o 150 mV“. GET /api/localities/{id}/cell-ranking?minutes=&offset=&top= (read; ems/cells/db.cell_ranking z samples). Nasazení: franta.

## v0.97.2 — rozsah osy napětí grafu 🔋 Články nastavitelný per lokalita: Lokality → sekce Hlídání článků → „graf článků — osa napětí od … do … V“ (cell_alert_config.y_min/y_max, výchozí 3,2–3,7 V). Blok na dashboardu si rozsah načte z konfigurace lokality (GET /cell-alert, read). Nasazení: franta.

## v0.97.1 — graf 🔋 Články: levá osa napětí článků výchozí rozsah 3–4 V (rozdíly mezi články jsou vidět; rozšíří se jen když data přesahují), popisky s 3 desetinnými místy, nulová linka jen když je 0 v rozsahu. MultiChart má nový prop `yRange`. Jen web.

## v0.97.0 — 🔋 Hlídání nerovnováhy článků baterie (denní kontrola + e-mail). Lokality → karta lokality → sekce „🔋 Hlídání článků baterie“: zapnuto, 4 parametry (SoC < X % → Δ > A mV; SoC > Y % → Δ > B mV; výchozí 30 % / 200 mV / 80 % / 150 mV) a hodina denní kontroly (výchozí po 6. h). Kolektor 1× za hodinu projde zapnuté lokality a je-li od poslední kontroly ≥ 23 h a lokální hodina ≥ check_hour, vyhodnotí posledních 24 h: minutové řady SoC packu + Umin/Umax článku (samples), per baterie najde největší Umax − Umin zvlášť při SoC < X a SoC > Y (plus celkově). Překročení → operační událost kind `cells` („Nerovnováha článků baterie – lokalita“ s detailem: baterie, SoC, Δ mV, Umin/Umax, čas) → zobrazí se ve výstrahách a notify_new_alerts ji pošle e-mailem uživatelům lokality se zapnutými notifikacemi (dedup). Tlačítka „Zkontrolovat teď (náhled)“ (bez odeslání) a „Zkontrolovat a odeslat“; tabulka výsledku per baterie, poslední kontrola. Nový modul ems/cells (db: cell_alert_config; service: check_locality/tick; routes: GET/PUT /api/localities/{id}/cell-alert, POST …/check?notify=). Změna konfigurace se zapisuje do událostí (kind config). Nasazení: franta.

## v0.96.3 — fix: Baterie 2 v bloku 🔋 Články chyběla. Adaptér podmiňoval platnost BMS bloku značkou 0xAA55 na jeho začátku — ta je ale podle skenu jen před blokem A (34345) a za oběma (34414); blok B začíná 34370 = 0. Nově platnost = Umin článku (+3) > 0. Nasazení: franta + ⬆ box.

## v0.96.2 — blok 🔋 Články: řádek s tlačítky období (6 h / 12 h / 24 h / 3 dny / 7 dní / 14 dní / 30 dní, aktivní zvýrazněné) nad volbou řad — dosud bylo okno jen přes − / + v hlavičce, což nebylo zřejmé. Historie článků začíná nasazením v0.96.0 + ⬆ boxu (dřív se blok BMS nečetl), SoC má historii plnou. Jen web.

## v0.96.1 — HOTFIX černé obrazovky dashboardu (v0.96.0): blok 🔋 Články volal pomocnou funkci `ago`, která v Dashboard.jsx neexistuje (je jen v Emsboxes.jsx) → ReferenceError při prvním vykreslení s daty BMS (po ⬆ boxu) → celá SPA spadla. Stejná třída chyby jako 0.85.1 (useAuth). Regresní pojistka: `web/eslint.config.mjs` + `npm run lint:undef` (pravidlo no-undef přes celé src) — součást smoke testu před každým balením. Jen web.

## v0.96.0 — 🔋 Články baterie (BMS) + energetické čítače měniče. Ze skenu 16. 10. 2026: blok 34345–34392 = dva shodné BMS bloky po 25 reg. (pack A 34345, pack B 34370, značka 0xAA55): +3 Umin článku (mV), +4 Umax, +5/+6 Tmin/Tmax (×0,1 °C), +7/+9 číslo článku s min/max (průběžné 1–165 = 11 modulů × 15 článků, potvrzeno Davidem: 11 modulů), +13 proud BMS (×0,1 A), +17 cykly, +19 článků/modul, +20 modulů. Adaptér čte BLOCK_BMS (1 dotaz navíc) a dává battery_cell_vmin/vmax/tmin/tmax/nmin/nmax_{1,2}, battery_bms_current_{1,2}, battery_cycles_{1,2}, battery_bms_modules_{1,2}, battery_bms_cells_per_module_{1,2}; přiřazení A→baterie 1 (param bms_swap otočí — K OVĚŘENÍ proti teplotám/proudu z karty baterií). BLOCK_BAT1 rozšířen na 33133–33180 → čítače měniče zdarma: energy_bat_charge/bat_discharge/import/export/load _today/_total (kWh) — křížová kontrola dopočtů. Všechny tyto „pomalé“ veličiny se UKLÁDAJÍ 1× za minutu (ems/core/diag.py SLOW_METRICS, gating v kolektoru i ingestu), nepočítají se do limitu sledovaných. Dashboard: nový blok „🔋 Články baterie (BMS)“ (prvek rolí dash:cells; za Souhrnem lokality): řádek „Nejslabší článek: box X, článek N (modul/pozice) — U V · největší rozptyl“, tabulka per baterie (min/max U, rozptyl mV, čísla článků s modulem a pozicí, teploty, proud BMS, cykly, moduly × články) a graf stejného typu jako Souhrn lokality (výchozí 24 h, ◀ ▶ − +) s volbou řad: SoC celkem / SoC B1 / SoC B2 (pravá osa %), Umin/Umax B1 a B2 (levá osa V), Tmax B1/B2 (čárkovaně); výběr si prohlížeč pamatuje. Audit katalog zná 33161–33180 a 34345–34390. Nasazení: franta + ⬆ box (adaptér).

## v0.95.0 — 🔬 Sken registrů měniče (krok 1 diagnostiky článků baterie). Cíl: najít, kde Solis vystavuje údaje BMS o článcích (max/min napětí článku + číslo článku + teploty; BMS po CAN typicky neposílá všechny články, jen extrémy — přesně to, co je potřeba pro „který článek v kterém boxu je nejslabší“). Adresy nejsou v naší ověřené mapě, proto nejdřív sken: Řízení → karta Solisu → „🔬 Sken registrů měniče“ (prvek rolí ctl:scan, endpoint admin): typ input/holding, rozsah, presety (33150–33260 BMS/články pack 1, 34292–34420 oblast packu 2, bloky baterií). POST /api/control/modules/{id}/scan rozdělí rozsah na dávky read_input/read_holding ve frontě povelů (max 400 registrů, dávka ≤ 40), UI polluje /command/{id} a skládá tabulku dec/hex/s16/×0,1/×0,01/×0,001; heuristika zvýrazní běhy ≥ 8 hodnot v pásmu LFP 2,5–3,8 V jako kandidáty na napětí článků (vč. adresy minima); 📋 kopírovat = text k odeslání. Přidán povel read_input do SOLIS_ACTIONS (box i kolektor ho umí — dispatch). Krok 2 (po určení adres): trvalá diagnostika „🔋 Články“ — per pack min/max článek, číslo článku, rozptyl, alert na nerovnováhu. Nasazení: franta; box netřeba (read_input dispatch už má).

## v0.94.2 — predikce se přepočítá hned po uložení parametrů lokality. Dosud se změna polohy / kWp / PV bloků (sklon, azimut, typ panelů, podíl) projevila až s dalším 3h tickem kolektoru (nebo ručním 🔄). Nyní „Uložit“ v bloku ☀️ Predikce výroby po uložení rovnou zavolá přepočet predikce (POST /api/forecast/{id}/refresh) a navazující obnovu plánu řízení (POST /api/planner/{id}/refresh); hláška říká počet bodů a zdroje (Open-Meteo / + Forecast.Solar — ten se kvůli limitu stahuje jen po uplynutí minimálního intervalu, jinak se recykluje cache). Tlačítko 🔄 přepočítat obnoví i plán. Jen web.

## v0.94.1 — 🔬 srovnávací graf MPPT. V kartě modulu pod skupinou „🔬 MPPT“ (viditelná při aktivní diagnostice) je blok „Porovnat v grafu“: zaškrtávátka výkon / napětí / proud × MPPT 1–4 v libovolné kombinaci v JEDNOM grafu (barva = číslo MPPT; výkon plně na levé ose v kW, napětí/proud čárkovaně na pravé ose s vlastním měřítkem). Výchozí = výkony všech čtyř MPPT; výběr si prohlížeč pamatuje (localStorage per modul). Okno a posun přebírá z ovládání grafu modulu (6 h … 30 dní, ◀ ▶). MultiChart rozšířen o řady s vlastní jednotkou (`unit`) a pravou osou (`axis: "right"`), export do xlsx s jednotkou řady. Jen web.

## v0.94.0 — 🔬 Diagnostika MPPT (časově omezená) + limit sledovaných bez technických veličin. Solis dává DC napětí/proud pro MPPT 1–4 v registrech 33049–33056 (standardní mapa; leží uvnitř bloku SYS1 33029–33058, který už čteme → ŽÁDNÝ dotaz na měnič navíc); jednotlivé stringy v rámci MPPT měnič nerozlišuje. Nové veličiny pv_voltage_1–4, pv_current_1–4, pv_power_1–4 (= U×I). Adaptér je posílá vždy, ale UKLÁDAJÍ se jen v okně params.mppt_diag_until modulu: Moduly → editace Solisu → panel „🔬 Diagnostika MPPT“ s tlačítky 1 h / 6 h / 24 h / 3 d / 7 d / 30 d / vypnout (PUT /api/control/modules/{id}/mppt-diag {hours}, control; zapisuje se do událostí lokality). Gating: collector (poll_device dle params) i ingest EMSBOXu (modules_for_box params) — ems/core/diag.py keep_metric. Collector 1× za hodinu maže diagnostické veličiny starší 30 dní. V kartě modulu se při aktivní diagnostice ukáže skupina „🔬 MPPT“; audit katalog zná 33049–33056. Limit 20 sledovaných: technické/křížové kontroly (inverter_state/fault, 33079, proudy fází, 33147, 33149) a diagnostika se do limitu NEPOČÍTAJÍ (dosud „vybráno 25/20“ kvůli nim) — mají vlastní skupiny v editaci. Nasazení: franta + ⬆ box (adaptér Solis čte na boxu).

## v0.93.0 — 🔎 Detail EMSBOXu + evidence bufferování. Fleet → tlačítko „🔎 detail“ u každého boxu (prvek rolí box:detail) otevře okno se vším, co o boxu víme: identita (lokalita, hostname, verze, spárováno, uptime, otisk a HW info z párování), síť (IP, Wi-Fi/LAN, heartbeat, ingest, posun hodin), systém (disk, RAM, buffer teď + historické maximum), zařízení na boxu se stavem čtení z heartbeatu, alertové události boxu, servisní akce (admin), surový poslední heartbeat. EVIDENCE BUFFEROVÁNÍ (dosud se znalo jen „buffer_rows teď“): server při každé dávce telemetrie zapisuje hodinovou statistiku (emsbox_sync_hourly: dávky, řádky, přijato, duplicity, dávky/řádky z bufferu, max. zpoždění dat; 90 dní) a detekuje EPIZODY (emsbox_buffer_episodes: agent posílá nejnovější napřed, takže dávka se vzorky staršími než 3 min = dohrávání; epizoda se otevře první takovou dávkou — data_from = nejstarší vzorek ≈ začátek výpadku, detected_at = obnova spojení — a zavře první čerstvou dávkou = buffer vyprázdněn; čítá řádky, duplicity, dávky, vrchol bufferu z heartbeatů; 1 rok). Detail ukazuje tabulku epizod (výpadek od/do, trvání, dohrání trvalo, řádků z bufferu) + souhrn (celkem dohráno, součet výpadků) + statistiku syncu 24 h/7 d/30 d/90 d. Evidence začíná nasazením této verze (zpětně existují jen alertové události offline s recovered_rows). Nové sloupce emsbox.uptime_s, last_heartbeat_body (bez wifi_psk), buffer_peak_rows. GET /api/emsboxes/{id}/detail (read; akce jen admin). Nasazení: franta (api+web); box netřeba.

## v0.92.2 — hotfix re-force smyčky po ořezu stropem („změna výkonu 940→940" každých 10 s, 11. 10.). Porovnání z v0.90.0 srovnávalo požadavek běžícího povelu (power_req 1000) s už ořezaným novým výkonem (940) → vždy „změna". Nově: požadavek vs požadavek (power_req) a ořezaný vs ořezaný výkon s hysterezí 0,3 kW (ořez se s FVE legitimně mění); důvod uvádí obě dvojice. Měnič dostával stále 940 — šlo o zahlcení auditu a sběrnice, ne o chybu řízení. Nasazení: franta (collector).

## v0.92.1 — audit: limity exportu v okénku nad Distribucí. Sken holdingů 17. 9.: blok 43070–43074 = [0, 2, 550, 8272, 91] → 43074 = limit exportu měniče ×0,1 kW (91 = 9,1 kW, ověřeno proti SolisCloud „maximální exportní výkon 9,1 kW"); 43070 = 0 pravděpodobně vypínač export limitation (k ověření v aplikaci); 43006/43007 = [1, 190] = power limit 19,0 % (= 9,5 kW z 50 kW, jiná funkce); 43110 = 33 potvrzeno. Collector: při zapnutém auditu čte blok 43070–43074 každých 15 min (read_holding, username audit). Audit grid_w nese `limits` = {tera_kw z planner_config, inverter_kw z 43074, switch_43070, čas čtení}; tooltip nad Distribucí ukazuje „🛡 strop TERA 9,1 kW · limit měniče (43074) 9,1 kW · vypínač 43070 = 0 · čteno HH:MM" + poznámku, že v nuceném vybíjení limiter měniče neplatí. Doporučení: planner grid_export_limit_kw = 9,1 (skutečný limit měniče), ne 9,45. Nasazení: franta.

## v0.92.0 — 🛡 STROP EXPORTU = NEJVYŠŠÍ PRIORITA (audit 16. 9. 12:58: FVE 13,6 + baterie 19,5 → AC měniče 31,8 kW, elektroměr −21,3 kW; Solis feed-in limiter v nuceném vybíjení NEPLATÍ). Tři vrstvy: (1) collector: každý force_discharge z ⏰/plánovače se při vydání ořeže na cap = strop − FVE + 0,3 kW (spotřeba domu se NEZAPOČÍTÁVÁ — je dopočtená); cap < 0,5 kW → místo vybíjení stop s důvodem „FVE ≥ strop → vybíjení do sítě zakázáno"; power_req zachová původní požadavek. (2) API: ruční force_discharge (🔻 tlačítko) stejný ořez, při FVE ≥ strop HTTP 409 se srozumitelnou hláškou; text v panelu tlačítka. (3) Export guard každý cyklus (10 s, bez čekacího intervalu): kombinuje preventivní cap podle FVE a reaktivní korekci podle MĚŘENÉ dodávky (33130); pod 0,5 kW → stop. Diagnostika hypotézy „elektroměr nevidí celý výkon": nové metriky inverter_current_l1–3 (33076–33078, blok zdarma); audit přidává inverter_ac_per_phase = U×I po fázích, Σ vs 33079 vs 33130 (chybějící fáze CT → elektroměr ~⅔ Σ). Feed-in limiter Solisu (43070/43073) v UI není; zápis až po ověření adres. Nasazení: franta + ⬆ box.

## v0.91.3 — přepínač „🔎 audit zapnut/vypnut" přesunut do hlavičky karty lokality (hned za název a adresu), pryč z predikčního bloku; jantarově zvýrazněn, když je zapnutý. Jen web.

## v0.91.2 — audit ve schématu: měřené křížové hodnoty přímo u dopočtených čísel (jen při zapnutém auditu): Dům → podtitulek „měnič (33147): 1,50 kW · dopočet vs měřeno", Baterie → řádek „měnič (33149): −0,50 kW" (jantarově). Flow endpoint vrací `xcheck`. Nález z auditu 16. 9. 00:52 (noc, self-use): dopočet domu 1 558 W vs měnič 1 500 W / AC 1 600 W → sedí; V×I packů −1 522 W vs 33149 −500 W → 33149 hrubý/neúplný, V×I potvrzeno bilancí. Jen franta.

## v0.91.1 — z prvního auditu: měřené křížové kontroly, guard na měřený export, SoC latch, pruh. (1) Nové metriky ZDARMA z už čtených bloků Solisu: house_load_inv (33147 zátěž domu podle měniče), battery_power_inv (33149 výkon baterie podle měniče), inverter_ac_power (33079); audit u load_w a battery_w ukazuje MĚŘENO vs DOPOČTENO vedle sebe (konec sporu 20 vs 9,45 kW při příštím snapshotu). (2) Export guard řídí podle MĚŘENÉ dodávky z 33130 (dopočtená spotřeba byla odvozená z výkonu baterie → kruh): nad stropem +0,3 kW ubere přesně o překročení, pod stropem s rezervou 0,5 kW přidává zpět k požadavku. (3) SoC podmínka se u force_charge/force_discharge nikdy nelatchuje (průběžná pojistka; vybíjení pod 25 % běželo jen díky latchi) — collector i kontrola pravidel. (4) Stavový pruh: „Vynucené vybíjení baterie · požadováno 10,0 kW (pravidlo 12 kW, sníženo stropem exportu) · cíl X %" — záměr, ne tvrzení o toku. (5) Audit: type zařízení. Nasazení: franta + ⬆ box (adaptér Solis).

## v0.91.0 — 🔎 Režim auditu lokality. Lokality → checkbox „🔎 Režim auditu" (sloupec localities.audit_mode). Zapnuto: (1) flow endpoint vrací `audit` — pro každou hodnotu schématu (pv_w, grid_w, battery_w, load_w, soc, today_kwh, import/export_kwh, cons_today_kwh) přesný VZOREC (doslovně jako v aggregate_now), zdrojové zařízení, metriku, surovou hodnotu s časem, registr(y) a dekódování; (2) ve schématu se po najetí na číslo (FVE, Distribuce, Dům, Baterie) zobrazí tooltip s těmito informacemi (mizí po odjetí); (3) tlačítko „📋 Audit snapshot" sestaví kompletní markdown: zařízení, všechny hodnoty se vzorci a zdroji, snapshot řídicí logiky (control_state, planner config/akce, výstupy), kontrola časových pravidel s realitou, katalog registrů s významem podle manuálu — kopírovat / stáhnout .md k odeslání. Nový modul ems/audit (registers.py = katalog Solis input/holding vč. 33147 zátěž domu a 33149 výkon baterie dle měniče jako křížové kontroly; flow.py = build_audit + to_markdown). GET /api/localities/{id}/audit/snapshot (read; vyžaduje zapnutý audit). Nasazení: franta.

## v0.90.1 — „Strop exportu do sítě (kW)" (grid_export_limit_kw) přidán i do ▼ Pokročilé karty 🧠 (dosud jen v žebříčku „Jak to chytře řídíme" pod řádkem prodeje přebytku); používá ho plánovač i export guard. Jen web.

## v0.90.0 — 🛡 Strop exportu při vybíjení (export guard). Motivace: pravidlo vybíjelo 12 kW do sítě 15 min přes strop 9,45 kW. Collector každý cyklus: běží-li force_discharge (⏰ / plánovač / ruční), spočte cap = spotřeba domu + grid_export_limit_kw − výroba FVE; je-li požadovaný výkon vyšší, pošle force_discharge s power = cap (reg), původní požadavek uloží do params.power_req; když strop povolí, vrátí výkon k požadavku. Hystereze 0,3 kW, max 1 zásah / 20 s / modul, username export-guard, důvod v auditu („strop exportu 9,45 kW: FVE 3,1 + baterie ≤ dům 2,5 + limit → 8,9 kW"). Smyčka pravidel bere power_req jako referenci (jinak by se s guardem přetahovala). Limit = 🧠 pole „Limit exportu (kW)". Nasazení: franta (collector).

## v0.89.4 — ⏰ pravidla: (1) přepnutí zapnuto/vypnuto už NEMAŽE název, výkon, dny: PUT s částečným tělem vracel přes model_dump() i DEFAULTY modelu (label "", power_kw 5, days 1234567) a update je bral jako zadané — nyní exclude_unset (jen skutečně poslaná pole); regres. (2) Změna parametrů BĚŽÍCÍHO pravidla se propíše do reality: collector re-forcuje i když akce zůstává stejná, ale liší se výkon (control_state.params.power vs požadovaný reg) — s důvodem „změna výkonu A→B"; ruční force se nepřebíjí (bod z fronty). Výstupy (eWeLink) už re-force řeší force_output každý cyklus. Nasazení: franta (api+collector).

## v0.89.3 — ⏰ výstupy se po konci pravidla VYPNOU. Výstup (spirála) sepnutý časovým plánem zůstával ON po konci okna, po vypnutí pravidla i po vypnutí plánovače — collector posílal jen aktivní pravidla a uvolnění chybělo (winddown výstupy ⏰ záměrně nechává od v0.84.2). Nově: každý cyklus projde výstupy lokality; je-li ON, není v aktivních ⏰ pravidlech a poslední rozhodnutí nese „časový plán" → force_output OFF s důvodem „konec okna / pravidlo neaktivní". Ruční zásah nebo plánovač (jiné rozhodnutí) se nepřebíjí. Nasazení: franta (collector).

## v0.89.2 — oprava popisku sítě v grafu Souhrn lokality: „Síť (odběr +/dodávka −)" — data mají + = odběr ze sítě (grid_power kladné = import), − = dodávka; popisek byl obráceně (bod z fronty). Jen web.

## v0.89.1 — tlačítka ⚡ NABÍT / 🔻 VYBÍT přesunuta POD schéma, zarovnaná pod uzel Baterie (levý odsazený blok s fialovou linkou a popiskem „🔋 Ruční ovládání baterie"), aby bylo zřejmé, že patří k baterii. Jen web.

## v0.89.0 — 🔻 VYBÍT BATERII do sítě (ruční, na cílové %) vedle ⚡ NABÍT. Jedna obecná komponenta ForceBtn se dvěma režimy (FORCE_MODES): vybíjení červené tlačítko, běžící stav fialový; default cíl 20 %, výkon 100 % z max_discharge_kw (flow endpoint ho nově vrací); potvrzení blokuje cíl ≥ aktuální SoC; automatický stop při poklesu na cíl (tick_soc_targets už vybíjení uměl); běží-li jeden povel, tlačítko opačného se schová. Samostatný klíč v rolích: dash:forcedischarge („🔻 Tlačítko VYBÍT BATERII do sítě"). Nasazení: franta.

## v0.88.10 — schéma: uzel Distribuce má pod aktuálním výkonem dnešní bilanci barevně: „▼ dnes 12,3 kWh" (odběr ze sítě, červeně) · „▲ 4,1 kWh" (dodávka do sítě, zeleně) — z import_kwh/export_kwh flow endpointu; obě rozložení. Jen web. Infra pozn.: Docker Hub přes IPv6 timeoutoval (gai.conf precedence IPv4 řeší).

## v0.88.9 — schéma: FVE i Dům ukazují „aktuální výkon / dnešní energie" — FVE „1,5 kW / 28,3 kWh" (today_kwh = energy_today měniče), Dům „4,3 kW / 29,4 kWh" (cons_today_kwh); podtitulek domu „výkon / dnes celkem", FVE si ponechává plán dnes/zítra. Jen web.

## v0.88.8 — menu rozdělené do sekcí + nikdy mimo plochu. Desktop: 4 krátké sekce s rozbalením (hover i klik): 📊 Přehled (Dashboard, 🌀 Tepelné čerpadlo) · 🎛 Řízení (Řízení, SPOT pravidla, eWeLink spínače) · 🔌 Zařízení (EMSBOXy, Moduly, Lokality) · ⚙️ Správa (Uživatelé a role); vpravo 👤 účet (Průvodce, Vzhled, Změnit heslo, Odhlásit). Lišta má díky tomu ~5 krátkých tlačítek a vejde se do každého desktopového okna; hamburger ☰ od 900 px níže ukazuje plochý seznam s nadpisy sekcí. Aktivní sekce zvýrazněná, dropdown se zavře po navigaci. Položky respektují oprávnění i viditelnost rolí (NAV_GROUPS v Layout.jsx = jedno místo pro úpravy menu). Jen web.

## v0.88.7 — responzivní menu: hamburger ☰ nastupuje už od šířky 1180 px (dřív 820 px) — menu s ~11 položkami + účtem v užším okně přetékalo doprava mimo dosah. Drobné info prvky (verze, spot, jméno) mizí až pod 820 px. Topbar má overflow: hidden jako pojistku. Jen web.

## v0.88.6 — stavové pruhy řízení (vynucené nabíjení, ohřev spirálou…) NAD schéma, hned pod nadpis lokality (vždy viditelné). Jen web.

## v0.88.5 — ikonky: explicitní uložení místo auto-save. Kliknutí = neuložený výběr (indikátor „● neuložený výběr"); dvě tlačítka s jasným textem: „💾 nastavit vybrané ikonky jako výchozí pro tento účet" (každý uživatel, per účet, všechna zařízení) a „💾 nastavit vybrané ikonky jako výchozí pro všechny" (jen admin, s potvrzením; zároveň smaže vlastní osobní odchylku, aby se sady nerozešly); „↩ výchozí" zahodí osobní volbu i rozpracovaný výběr. Jen web.

## v0.88.4 — tlačítko NABÍT transparentněji: hlavní tlačítko už nenese předvyplněné hodnoty („na 100 % (20 kW)" působilo jako hotový příkaz) — říká „⚡ NABÍT BATERII ze sítě… (zvolíš cíl % a výkon)"; rozbalený panel má úvodní větu (nabíjení začne až po potvrzení, samo skončí při cíli), popisky „Cíl" / „Výkon" a potvrzovací tlačítko nese konkrétní volbu: „✅ Nabít na 60 % výkonem 12 kW". Jen web.

## v0.88.3 — 🧠 pokročilé: doplněno pole „Max nabíjení (kW)" (max_charge_kw) vedle „Max vybíjení" — dosud jen v žebříčku, pro uživatele neviditelné; přitom řídí velikost bloků nabíjení plánovače i výkon tlačítka NABÍT. Jen web.

## v0.88.2 — dashboard: stavové pruhy řízení (Vynucené nabíjení…) přesunuty MEZI schéma a souhrn lokality a jsou VŽDY vidět — i při sbalené lokalitě (dřív uvnitř sbalovacího bloku). Tlačítko NABÍT: druhý posuvník „Výkon 10–100 % z maxima" + editbox, přepočet na kW (z max_charge_kw), výkon v popisku tlačítka, v potvrzení i v žlutém stavu „NABÍJÍM na X % · Y kW · teď Z %". Jen web.

## v0.88.1 — (1) Osobní volba ikonek per UŽIVATEL na serveru (GET/PUT/DELETE /api/ui-prefs/{key}, klíč user:<jméno>:flow-icons v ui_defaults): ukládá se automaticky při kliknutí, sleduje uživatele na všech zařízeních (dřív jen localStorage prohlížeče); „↩ výchozí" osobní volbu smaže; admin „výchozí pro všechny" beze změny. (2) Oprava tlačítka NABÍT: řídilo první zařízení lokality (UVR/TČ → „Fronta povelů je zatím pro adaptér solis"); flow endpoint nově vrací control_module = řiditelný Solis lokality a tlačítko cílí na něj. Priorita: ruční nucené nabíjení přebíjí plánovač i ⏰, po dosažení cíle se řízení vrací automaticky. Nasazení: franta.

## v0.88.0 — ⚡ NABÍT BATERII na % přímo ze schématu. Výrazné zelené tlačítko pod hlavičkou schématu (jen s právem control; v editoru rolí skrytelné klíčem dash:forcecharge): klik → posuvník 5–100 % + editbox + info (aktuální SoC, výkon = max_charge_kw z plánovače) → ✅ Potvrdit (confirm dialog s dopadem) → force_charge s params {power, target_soc, source:manual}. Nový parametr target_soc (validace 5–100) — collector tick_soc_targets každý cyklus: dosažen cíl → automatický stop (username cíl-soc, reason „cíl SoC X % dosažen") + 🔔 událost; guard proti opakování. Za běhu tlačítko zežloutne „⚡ NABÍJÍM na X % · teď Y % — ⏹ zastavit" (stav z /api/control/states, obnova 10 s). Flow endpoint nově vrací max_charge_kw. Potvrzení blokuje cíl ≤ aktuální SoC. Nasazení: franta (api+collector+web).

## v0.87.1 — 🧹 průhledné pozadí vložených ikonek. Server při uploadu odebere barvu pozadí: barva = medián rohů obrázku (odolné proti kurzoru v rohu), od OKRAJŮ flood-fill přes pixely v toleranci → alpha 0 — vnitřní plochy téže barvy oddělené kresbou zůstávají (kouzelná hůlka od kraje). Před tím zmenšení na max 320 px (rychlost). Parametry ?transparent=true&tol=40 (0–120; test: bílé pozadí pryč, bílé okno domečku zachováno). UI v 📋 režimu: checkbox „průhledné pozadí" + posuvník tolerance s nápovědou (málo = přesná barva, hodně = přechody/šum JPG). Ikona se tak správně chová při změně pozadí/tématu. Nasazení: franta.

## v0.87.0 — 📋 vlastní ikonky ze schránky (Ctrl+V). Ve ⚙️ výběru ikonek má každý prvek (Znak FVE, Slunce, Mrak, Distribuce, Dům, TČ, Baterie, Topné výstupy) tlačítko 📋 (admin): klik → Ctrl+V vloží obrázek ze schránky Windows (Win+Shift+S výřez, print screen) → POST /api/ui-icons?element=… → server (Pillow) ořízne prázdné okraje, zmenší na 64×64 se zachováním poměru na průhledný podklad a uloží jako WebP q80 (typicky 0,4–3 kB; test: 640×400 PNG → 384 B) do tabulky ui_icons → ikona se hned přiřadí a objeví v nabídce daného prvku (i pro ostatní uživatele; admin ji může ✖ smazat). Servírování GET /api/ui-icons/{id} veřejně s immutable cache (<image href> neposílá token). Cesta /api/ui-icons/N funguje v uzlech i v „výchozí pro všechny". Deps api: pillow, python-multipart (rebuild api). Nasazení: franta.

## v0.86.2 — FVE uzel jako trojice: znak FVE + slunce + mrak. Ikona „pv" je nyní ZNAK FVE (výchozí Davidův fve.svg; volby 🔆🔅🔋🏭), nový klíč „sun" = slunce (☀️🌞🌤️🔆) a mrak se překrývá pouze přes slunce podle oblačnosti (frac 0 = žádný). V uzlu: znak vlevo, slunce+mrak vpravo, titulek = slovní počasí. Pomocné komponenty Ico (emoji/SVG jednotně) a SunCloud. Ostatní uzly beze změny. ⚙️ výběr má nové řádky „Znak FVE" a „Slunce". Jen web.

## v0.86.1 — hotfix mraku: cloud_days filtroval source='open-meteo', v DB je 'open_meteo' → 0 řádků → žádný mrak ani text. Dotaz nově bere poslední fetch bez ohledu na zdroj. (Oblačnost v DB je: 2016 hodnot, průměr 55 %.) Nasazení: franta (api).

## v0.86.0 — ☁️ mrak přes sluníčko + slovní počasí + výchozí ikonky pro všechny. (1) API flow: cloud_days = průměrná oblačnost (%) přes denní hodiny 7–19 pro dnes/zítra z weather_forecast (Open-Meteo cloud_cover, které už ukládáme). (2) FVE uzel schématu: CloudOverlay — mrak se zvětšuje s oblačností (0 % = žádný; roste od 45 % do 140 % velikosti slunce a posouvá se zprava do středu → při 50 % vidět půl slunce, při 90 % jen chloupek paprsku, při 100 % slunce zakryté). Titulek uzlu = slovní předpověď „dnes zataženo · zítra slunečno" (0–25 slunečno, 25–50 polojasno, 50–75 zataženo, 75–100 škaredě zataženo), písmo se dlouhému textu zmenší. (3) Mrak ve ⚙️ výběru ikonek (☁️ 🌥️ 🌫️ + vlastní mrak.svg v jednotném stylu). (4) Výchozí sada ikonek pro VŠECHNY uživatele: admin tlačítko „💾 nastavit jako výchozí pro všechny" (uloží aktuální sadu na server: ui_defaults klíč flow-icons, GET read / PUT admin); pořadí vestavěné → serverové výchozí → osobní volba v prohlížeči; „↩ výchozí" zahodí osobní odchylku. Nasazení: franta.

## v0.85.2 — Wi-Fi boot-proof: watchdog + nekonečné pokusy. Diagnóza z journalu pilotu: Wi-Fi profil z UI se po bootu aktivuje správně (autoconnect, psk flags 0, heslo ověřeno PBKDF2 = funkční hex), ale 3 s po nahození wlan0 spadne 4-way handshake (transientní — firmware/regdom), NM přejde do need-auth „asking for new key", nikdo klíč nedodá → NM to VZDÁ a příznak „secrets neplatné" pak blokuje i ruční con up („Secrets were required"). Všechny 3 BSSID SSID smart přitom heslo berou. Oprava: (1) handler wifi_connect zakládá profil s connection.autoconnect-retries 0 + connection.auth-retries 0 (NM zkouší donekonečna místo vzdání); (2) agent: wifi_watchdog — každých 60 s: wlan0 bez aktivní Wi-Fi, profil s autoconnect, SSID v dosahu → znovu vtiskne uložené psk (resetuje příznak) a con up, max 1×/5 min, logováno. PROVISIONING doc: sekce Wi-Fi po bootu. Na pilotu jednorázově nmcli con mod smart …-retries 0. Nasazení: ⬆ box; franta tar+push.

## v0.85.1 — hotfix černé obrazovky: Dashboard.jsx používal useAuth() bez importu (ReferenceError při renderu → prázdná stránka pro všechny role). Vite to při buildu nezachytí (globální reference), proto přidán build-time regres: každý soubor s useAuth() musí importovat ../auth. Jen web.

## v0.85.0 — Vlastní role (user1…n) s viditelností prvků UI. Backend: tabulka custom_roles (name, base=viewer|operator|admin, hidden JSONB) + cache v paměti (ems/auth/roles.py; permissions_for/hidden_for), get_current_user bere práva přes permissions_for → vlastní role dědí práva ze základní; login i /auth/me vrací `hidden`; role uživatele je volný string validovaný proti známým rolím; admin endpointy GET/POST/PUT/DELETE /api/admin/roles (delete odmítne roli s uživateli). Frontend: web/src/uiCatalog.js = jediný katalog prvků (page:* = celá stránka/menu; dash:*, ctl:*, box:* = panely) — přidání panelu = 1 řádek + vis("klíč"); useAuth().vis(key); Layout skrývá položky menu a u skryté stránky místo obsahu hlásí „není pro tvou roli dostupná"; gating v Dashboard (karty, schéma, pruhy, grafy, predikce, teploty, panely zařízení, náklady), Řízení (nápověda, souhrn, karta plánovače, ⏰ uvnitř, ruční střídač, zdroje řízení, spotřebiče, audit), EMSBOXy (servisní akce, Wi-Fi heslo). Administrace uživatelů: sekce „Role a viditelnost" — založit roli, základní oprávnění, mřížka stránek s podpoložkami (zaškrtnuto = viditelné; odškrtnutí stránky skryje i její panely), výběr role u uživatelů nabízí i vlastní. Změna se u uživatele projeví po dalším přihlášení/obnovení. Pozn.: skrytí je UI vrstva pro přehlednost, ne bezpečnostní hranice — API práva dál řídí base role. Nasazení: franta.

## v0.84.3 — přesný popis vypínače 🧠 Chytré řízení v UI (po změně sémantiky v0.84.1). Zapnuto: „plánovač řídí baterii i spotřebiče" + věta co dělá (hodinový přepočet 24–48 h, nabíjení levné/záporné, vybíjení, spirála dle přebytku/anti-ořezu; ⏰ má přednost). Vypnuto: „plánovač jen počítá, neřídí" + explicitně CO NEFUNGUJE (automatické povely plánovače; plán jen náhled; při vypnutí uvolnění drženého) a CO FUNGUJE DÁL (⏰ časový plán vč. výstupů, ⚡ spot pravidla, ruční povely, alarmy, samoléčba, měření). Jen web.

## v0.84.2 — hotfix smyčky spirály (zapnout/vypnout po 10 s). Po v0.84.1 ⏰ pravidlo výstup sepnulo („časový plán: …"), ale winddown (uvolnění výstupů při vypnutém plánovači) ho hned rozepnul, protože force_output ukládá KAŽDÉ rozhodnutí s prefixem „Chytré řízení:" — winddown tak nerozeznal ⏰ od plánovače. Nově winddown nechává výstupy, jejichž rozhodnutí obsahuje „časový plán" (a ruční), na pokoji. Nasazení: franta (collector).

## v0.84.1 — KRITICKÉ: ⏰ časový plán běží i při vypnutém 🧠 plánovači. Odhaleno kontrolou z v0.84.0 (SoC „?"): collector vyhodnocoval časová pravidla JEN uvnitř smyčky přes lokality se zapnutým plánovačem (controlled_devices gatováno planner_config.enabled → early return) — s vypnutým Chytrým řízením ⏰ pravidla (baterie i eWeLink výstupy, spirála 10–17 h) TIŠE NEBĚŽELA. Relikt z doby jediného vypínače; od per-modul zdrojů 🧠/⏰/⚡ nemá platit. Oprava: smyčka běží pro všechny lokality s povelovým povolením; při vypnutém plánovači je jeho pick neutrální (plan_pick=None → řídí jen ⏰, po konci okna úklid stopem), spirála z plánu se neřeší, current_action se nečte. Kontrola podmínek: zařízení bez gatingu (SoC už není „?"), hlavička hlásí „🧠 plánovač vypnut — ⏰ pravidla běží nezávisle". Regres pick_control. Nasazení: franta (collector!).

## v0.84.0 — 🔍 Kontrola podmínek časového plánu s realitou. Tlačítko nad seznamem ⏰ pravidel: GET /api/planner/{lid}/time-rules/check vyhodnotí KAŽDÉ pravidlo proti aktuální realitě stejnými funkcemi a vstupy jako collector (_rule_active pro den/okno, rule_conditions_explain pro ☀️/🔋/💰 vč. latch stavu, SoC z _soc_now, spot z OTE, plán výroby dnes/zítra ze snapshotu). Výsledek per pravidlo: zapnuto / den / okno / každá podmínka s hodnotou vs prahem ✅❌ (🔒 = drženo z vstupu do okna) / logika A|NEBO / verdikt ✅ „spustilo by se TEĎ" nebo ⛔; u bateriových pravidel navíc „▶ TOTO pravidlo teď řídí baterii" vs „přebito dřívějším". Hlavička ukazuje vstupy (čas, SoC, spot, výroba) a kdo aktuálně drží řízení baterie. Konec hádání „proč pravidlo nejede". Nasazení: franta.

## v0.83.1 — práh záporné ceny + vyjasnění distribuce. Ověřeno v pricing/cost.py: planner porovnává CELKOVOU cenu odběru import_czk = (spot + přirážka + distribuce VT/NT + poplatky)/1000 — distribuce JE započtena, „záporná cena" = skutečně záporná pro zákazníka (holý spot −0,3 Kč/kWh při distribuci 1,5 nabíjení nespustí). Nově konfigurovatelný práh neg_price_threshold_czk (Kč/kWh, default 0): nabíjí se až když celková cena < −práh — rezerva na opotřebení baterie/účinnost cyklu. core.plan(neg_price_threshold=…), whitelist, migrace, UI pole „až od výdělku [x] Kč/kWh (vč. distribuce)" s vysvětlujícím tooltipem. Regres: práh 0 nabíjí, 0.5 ne (při ceně −0,2), 💸 vypnuto nenabíjí ani při −2 Kč. Nasazení: franta.

## v0.83.0 — 💸 samostatný vypínač nabíjení při záporné ceně (rozhodnutí (c), 9. 9.). Nový klíč planner_config.neg_price_charge_enabled (default TRUE; migrace sloupce; v CONFIG_DEFAULTS → prochází whitelistem — poučení z v0.81.4) → service předává core.plan(neg_price_pull=…), kde záporná větev (p_imp<0 → aktivní tah ze sítě) už existovala, jen byla natvrdo zapnutá. Nezávislé na „🔌 nabíjet ze sítě při levném spotu": lze vypnout běžné levné nabíjení a zápornou cenu dál využívat, nebo naopak. UI: druhý checkbox v 🧠 kartě s vysvětlujícím tooltipem; změna auditována do 🔔 („Nabíjení při záporné ceně ZAPNUTO/VYPNUTO"). Uzavírá nejstarší otevřený dluh planneru. Nasazení: franta.

## v0.82.8 — konzole: definitivní oprava padání shellu (~370 ms). Reprodukováno PTY testem: host shell umíral, protože (a) běžel jako login `-l` a doběhl profil, (b) mezi pty.fork a startem čtení bylo okno, kdy PTY nikdo nečetl → bash dostal EOF a skončil. Oprava: shell nyní `-i` (interaktivní, nečeká na profil); čtecí úlohy pty_to_ws/ws_to_pty se spouštějí IHNED a teprve po jejich startu (sleep 0.15 s) se pošle pobídkový \n (dřív bylo pořadí opačné — sleep+write před čtením). ping_interval/timeout 30 s. Fallbacky bash→sh, host→kontejner zachovány. Tohle byl důvod, proč konzole „ožila" až po ručním PTY testu (ten shodou náhod četl PTY okamžitě). Nasazení: ⬆ box (jen agent). Franta: tar+push.

## v0.82.7 — konzole: robustní start + čistý stavový řádek + úklid relikta. (1) Start session: odstraněn `clear` (způsoboval na některých shellech EOF a pád), místo něj krátká prodleva + \n → prompt naskočí spolehlivě i po rebootu boxu, bez „zahřívacího" testu. (2) Konzole je session, ne dokončitelná úloha — uzavření WS nově zapíše stav done/failed s trváním („konzole ukončena (N s)" / „box se nepřipojil"); konec uvízlého „📨 provádí se…" (db.finish_console aktualizuje emsbox i emsbox_action_log). (3) provision.sh zamaskuje starý host systemd emsbox-agent.service (venv agent z doby před Dockerem — na pilotu selhával „/opt/emsbox/venv/bin/python: No such file" a plnil journal; agent běží v Dockeru). Nasazení: franta + ⬆ box; na pilotu volitelně ručně zamaskovat starou službu (blok níže).

## v0.82.6 — 🖥 konzole běží NA HOSTU (Raspberry). Dosud shell běžel uvnitř kontejneru agenta (chyběl ps, dmesg „not permitted", su jen kosmetické) — nevhodné pro servis. Nově agent spouští shell přes `nsenter -t 1 -m -u -i -n -p -- /bin/bash -l` do PID 1 hosta → technik má ps/top/dmesg/journalctl/systemctl/nmcli/df celého Pi. Vyžaduje docker run s `--pid host --cap-add SYS_ADMIN --cap-add SYS_PTRACE` a nsenter v image (util-linux); do image doplněny i procps + iputils-ping + iproute2. Fallback do kontejnerového shellu, když prostředí host přístup nedovolí. provision.sh i (referenční) emsbox-update aktualizovány; PROVISIONING doc sekce 7. POZOR: pilotní box je nutné přepnout na nové docker run PŘÍMO (--pid host nejde přidat za běhu) — jednorázový blok níže; ⬆ update z fleetu sám o sobě flagy nezmění, protože kontejner běží ze starých parametrů. Nasazení: franta + ruční re-run kontejneru na boxu.

## v0.82.5 — konzole KONEČNĚ: oprava race condition na obou koncích. Log ukázal příčinu „[spojení ukončeno]": WS handshake i auth i token byly OK (agent shell nastartoval), ale broker i agent se zavřeli do ~150 ms — server pumpoval obě strany a finally jedné hned zabil druhou; agent měl wait(FIRST_COMPLETED) → prázdné čtení PTY okamžitě ukončilo obojí (ConnectionClosedError / WebSocketDisconnect 1006). (1) Server: model Session s rendez-vous — čeká na OBĚ strany (event ready, timeout 75 s), pak obousměrný relay; jednotný _teardown zavírá obě WS jednou, závěrečné hlášky se posílají až po spojení. (2) Agent: dvě úlohy sdílejí Event `stop`, konec jedné čistě ukončí druhou (žádný FIRST_COMPLETED kill); ping_interval drží spojení; PTY dostane úvodní PS1+clear, aby shell hned vykreslil prompt. Přidán logging odmítnutí agenta (4403) a otevření session. Nasazení: franta + ⬆ box.

## v0.82.4 — konzole: poslední článek. Agent při otevírání konzole sahal na self.link.token, který v ServerLink neexistoval (token žil jen v _headers) → AttributeError → box se nikdy nepřipojil („⏳ čekám na box" do timeoutu; na boxu v logu „session skončila: 'ServerLink' object has no attribute 'token'"). ServerLink nově drží self.token veřejně. Řetěz oprav konzole kompletní: v0.82.2 permission auth, v0.82.3 nginx WS upgrade, v0.82.4 token agenta. Nasazení: franta + ⬆ box.

## v0.82.3 — konzole: WS průchod nginxem. Handshake konzole umíral ve web kontejneru: teraems.com → Caddy (WS umí) → nginx webu → api, a nginx WebSocket upgrade bez explicitních hlaviček NEPROPOUŠTÍ (api proto mlčelo — požadavek k němu nedošel, websockets knihovna přitom v image je). nginx.conf: dedikovaná location pro /api/emsboxes/{id}/console/ws a /api/ingest/v1/console/ s proxy_http_version 1.1 + Upgrade/Connection hlavičkami a read/send timeout 1800 s; běžné /api beze změny. Nasazení: franta (stačí web, ale standardně trojice; box beze změny).

## v0.82.2 — dvě opravy z křtu. (1) 🖥 Konzole odmítala WS („[spojení ukončeno]" hned po otevření): kontrola byla role=='admin', správně je PERMISSION admin přes ROLE_PERMISSIONS (jako zbytek aplikace) — role s admin oprávněním jiného jména neprošla; odmítnutí se nově loguje s důvodem do api logu. (2) Wi-Fi připojení z lokálního UI padalo na „802-11-wireless-security.key-mgmt: property is missing" — `nmcli dev wifi connect` na netplan/NM kombinaci nedoplní key-mgmt; profil se nyní zakládá explicitně (con add + wifi-sec.key-mgmt wpa-psk + psk, autoconnect, starý profil téhož SSID se smaže) a aktivuje con up; otevřené sítě bez hesla jdou bez security bloku. Nasazení: franta + ⬆ box (localui je v image agenta).

## v0.82.2 — hotfix Wi-Fi připojení z lokálního UI: `nmcli dev wifi connect` na netplan/NM systémech padá na „802-11-wireless-security.key-mgmt: property is missing". Handler nově staví profil explicitně: smaže kolizní connection téhož jména → `con add` s wifi-sec.key-mgmt wpa-psk (u otevřených sítí bez security) + autoconnect priorita 10 → `con up`; při neúspěchu up profil uklidí a vrátí chybu NM. Nasazení: franta (tar+push) + box ⬆ z fleetu.

## v0.82.1 — 🖥 Servisní konzole boxu z fleetu. Tlačítko „🖥 konzole" u každého spárovaného boxu otevře plnohodnotný terminál (xterm.js) přímo v prohlížeči: admin WS /api/emsboxes/{id}/console/ws?token=JWT (jen role admin) → server založí session a přes pending_action open_console:<sid> ji doručí boxu (audit log akcí ji zaznamená vč. uživatele) → agent se ODCHOZÍM WebSocketem (box token) připojí na /api/ingest/v1/console/{sid} a spustí PTY /bin/sh — server oba konce mostí. Shell běží v kontejneru agenta: díky --network host a nmcli přes D-Bus z něj vyřešíš síť, DNS, /data, ping/curl — přesně dnešní kategorie závad; host-level akce mají vlastní tlačítka (update/reset). Protokol JSON {i/o/r(esize)}, idle timeout 15 min, konec jedné strany zavírá obě. Nové deps: websockets (box image), @xterm/xterm + addon-fit (web, npm vrstva se 1× přestaví). Nasazení: franta + box (⬆ z fleetu po franta push — Dockerfile se změnil).

## v0.82.0 — síťová odolnost EMSBOXu (lekce z výpadku 9. 9.). (1) docker run agenta nově mountuje /etc/resolv.conf:ro — DNS kontejneru vždy kopíruje hosta; po přepnutí Wi-Fi↔LAN box přestává umírat na „Temporary failure in name resolution" (dnešní příčina offline stavu při zdravém hostu). provision.sh i emsbox-update aktualizovány. (2) ensure_factory_wifi: existence profilu se testuje výpisem všech jmen (con show <name> na netplan/NM systémech nespolehlivé — proto se na pilotu namnožilo 10 kopií emsbox-default, které po rebootu dusily wlan0) + samo-úklid duplicit při startu. (3) PROVISIONING doc: sekce „Síťové lekce" (netplan backend persistuje správně — statická IP reboot PŘEŽILA; PSK re-vtisknutí po přegenerování; DNS mount povinný). Rollback guard = v0.82.1. Nasazení: franta + na pilotu JEDNORÁZOVĚ přepsat /usr/local/bin/emsbox-update (nový mount) a pak ⬆ update z fleetu.

## v0.81.8 — vlastní SVG ikonky ve schématu. Šest Davidových SVG (fve, distribuce, dům, tepelné čerpadlo, baterie, topení) přidáno do ⚙️ výběru ikonek; nové klíče Baterie a Topné výstupy (♨️/🔥/SVG — použije se u výstupů s ohřevem v názvu). Zpracování při importu: odstraněna c2pa metadata (7,7 kB → ~0,5 kB na soubor) a ZAPEČENY barvy (<style> stroke #dbe4ee + akcent #e3b341) — uvnitř <image> nefunguje currentColor ani CSS proměnné stránky, bez zapečení by kresby byly černé na tmavém pozadí. FlowNode i picker umí cestu (/flow-icons/*.svg) vedle emoji; servírováno z web/public. Jen rebuild webu (+api verze).

## v0.81.7 — ⚡ schéma: volitelné ikonky + zítřek + opravy. (1) ⚙️ v hlavičce schématu otevře výběr ikonek pro FVE (☀️🌞🔆🌤️🔅), Distribuci (🗼⚡🔌🏭🛰️), Dům (🏠🏡🏢🛖🏰) a TČ (🌀♨️❄️🌡️💨) — volba per prohlížeč (localStorage), zvýrazněná aktivní. (2) FVE box ukazuje „plán dnes X · zítra Y kWh". (3) Energetická kolečka s bleskem +50 % (r≥7,8). (4) OPRAVA: kompaktní boxy (výstupy eWeLink, TČ v desktop layoutu, h=54) kreslily „zapnuto/vypnuto" MIMO box (layout počítal s h=84) — nový kompaktní režim FlowNode (ikona vlevo, texty uvnitř). Jen rebuild webu (+api pro verzi v hlavičce dle standardu trojice).

## v0.81.6 — schéma dotaženo: (1) markery šipek se generují pro VŠECHNY barvy hran — #39c5cf (a rezerva #f85149) chyběl v seznamu, jeho tok byl bez šipky. (2) Energetické kolečko zvětšeno (r≥5,2, roste s výkonem) a nese uprostřed ⚡ blesk (animateMotion na <g>). Pozn. k v0.81.5: verze v hlavičce se nezměnila, protože deploy blok rebuildoval jen web — /api/version servíruje API kontejner; bloky se vrací k plné trojici api+collector+web.

## v0.81.5 — ⚡ schéma: zvýrazněné směry toků. (1) Šipky mají PEVNOU velikost nezávislou na tloušťce čáry (markerUnits=userSpaceOnUse — dřív se u slabých toků zmenšovaly do ztracena) a obrys v barvě pozadí pro čitelnost na čarách. (2) Tvar šipky protáhlý dart (16:10 s vykousnutým zadkem) místo rovnoramenného trojúhelníku — směr je zřejmý na první pohled. (3) Po každé aktivní čáře putují VE SMĚRU TOKU dvě „energetická kolečka" (animateMotion po stejné cestě, střídavě à 1,1 s, velikost dle výkonu, obrys pozadí) — pohyb už nesplývá s čárkováním. Jen rebuild webu.

## v0.81.4 — KRITICKÝ hotfix grid_charge_enabled: klíč chyběl v CONFIG_DEFAULTS (whitelist _CFG_KEYS) → upsert_config ukládaný stav TIŠE ZAHAZOVAL (checkbox se po uložení vracel na zaškrtnuto) a get_config ho nevracel → planner četl vždy default TRUE — nabíjení ze sítě při levném spotu NEŠLO reálně vypnout ani SQL UPDATEm (§4 z v0.73.1 byl bez účinku!). Vysvětluje pozorování „dost FVE, a přesto import + nabíjení": charge_grid force jede na plný výkon bez ohledu na výrobu. Oprava: klíč v defaults; regres: round-trip False projde whitelistem. Po nasazení flag konečně poslouchá DB/checkbox. Nasazení: franta (api+collector).

## v0.81.3 — popisek TČ modelu doplněn na plné označení: „Stiebel Eltron HPA-O 13 C Premium (TČ, přes ISG)". Jen rebuild webu.

## v0.81.2 — Formulář modulu: pořadí a závislý výběr. Pole jdou logicky: ID → Název → TYP ZAŘÍZENÍ → MODEL/ZAŘÍZENÍ (přejmenováno z „Adaptér"). Výběr modelu je FILTROVANÝ typem: 🌀 TČ nabídne jen Stiebel Eltron ISG, hybridní střídač jen Solis/GoodWe, čidla jen UVR/CMI (mapa ADAPTER_TYPES; mock umí vše — vývoj). Změna typu automaticky přepne model na první podporovaný (vč. výchozího portu); typ bez modelů ukáže „— zatím žádný podporovaný model —". Odpadá dřívější obrácená logika (model určoval typ). Jen rebuild webu.

## v0.81.1 — Typ zařízení lidsky. Výběr i tabulka Modulů místo surových hodnot (hybrid/storage/load/grid_point…) ukazují české popisky s ikonami: 🔋 Hybridní střídač (FVE + baterie) · ☀️ Výrobna · 🔋 Bateriové úložiště · 🔌 Spotřebič/řízená zátěž · 🗼 Měření odběrného místa (elektroměr) · 🌡️ Čidla · 🌀 Tepelné čerpadlo. Hodnoty v DB beze změny (jsou funkční — backend filtry, např. heat_pump), překládá se jen fasáda. Jen rebuild webu.

## v0.81.0 — Verze v hlavičce + úklid typu modulu. (1) Hlavička teraems ukazuje místo „pilot" ŽIVOU verzi platformy (nový GET /api/version bez auth, hook v Layoutu → „v0.81.0"). (2) Pole „Typ modulu" (čtecí/zápisový—fáze C/logika—fáze D) byl nepoužívaný relikt fázového plánu — greppem ověřeno, že modules.kind žádná logika nečte. Z formuláře ODSTRANĚNO (kind se interně dál ukládá kvůli kompatibilitě, default source_read); sloupec Typ v tabulce nahrazen „Schopnosti" ODVOZENÝMI z reálné konfigurace: 📖 čtení (vždy) · 🎛 řízení (má povolené povely) · 🤖 automatika (řízení + aspoň jeden zapnutý zdroj 🧠/⏰/⚡) — u Solisu tedy 📖 🎛 🤖 podle skutečnosti, žádná ruční volba, žádné lhaní. Jen franta.

## v0.80.2 — UI drobnosti: (1) volba připojení modulu „přímo (server)" přejmenována laicky na „🌐 po síti (Modbus TCP/IP — server čte zařízení přímo)"; stejné pojmenování v hlavičce diagnostiky. (2) Tabulka Modulů přetékala přes okraj panelu (od přidání 🔬) — nyní vodorovný posuv UVNITŘ panelu (overflow-x: auto + minWidth), stejné chování jako na mobilu. Jen rebuild webu.

## v0.80.1 — Audit log servisních akcí boxů. Nová tabulka emsbox_action_log (box, akce, UŽIVATEL, stav, detail, časy) — každá akce z fleetu se trvale zapíše a její životní cyklus se do řádku propisuje (pending→delivered→done/failed). Stavový řádek ve fleetu nově ukazuje „· zadal {uživatel}" a má odkaz „📜 historie" — rozbalí posledních 30 akcí boxu (kdy/akce/kdo/stav/detail). Endpoint GET /api/emsboxes/{id}/actions (admin). Username se předává z obou akčních endpointů. Nasazení: jen franta (agent beze změny — box rebuild NENÍ třeba; klidně ale ⬆ tlačítkem, ať se zapíše první řádek historie 😄).

## v0.80.0 — Stavový řádek servisních akcí ve fleetu. Každá akce (⬆ update, 🔐 reset — a budoucí) má životní cyklus viditelný pod řádkem boxu: ⏳ „zadán pokyn — čeká na vyzvednutí" → 📨 „předán boxu — provádí se…" → ✅ „úspěšně provedeno (detail)" / ❌ „selhalo — důvod", vždy s časem. Mechanika: emsbox sloupce last_action/status/at/detail (migrace); set_pending_action zakládá pending (u update_agent si uloží aktuální verzi), pop → delivered, dokončení dvěma cestami: (a) agent po vykonání pošle v dalším heartbeatu action_result {action, ok, detail} — reset hesla („heslo smazáno, čeká na nové"), (b) update_agent server rozpozná SÁM ze změny agent_version proti verzi při zadání → ✅ „verze X → Y" (starý kontejner ack poslat nemůže — umírá v rebuildu). Fleet auto-refresh průběh ukazuje živě. Nasazení: franta + box (⬆ tlačítkem — průběh updatu bude poprvé vidět ve vlastním stavovém řádku 😄).

## v0.79.1 — hotfix: set-password lokálního UI přijímal PRÁZDNÉ heslo (po dálkovém resetu šlo omylem uložit "" — Enter/klik s nevyplněným polem → následné „špatné heslo" na cokoliv). Server nově vyžaduje min. 4 znaky (400 s hláškou), JS prázdné pole neodešle. Nasazení: jen box (⬆ update z fleetu — první ostrý dálkový update!). Franta: tar+push kvůli repu.

## v0.79.0 — ⬆ Dálkový update EMSBOXu + sjednocené verzování. (1) AGENT_VERSION nově = ems.__version__ (jedno repo, jedna verze — fleet i box ukážou 0.79.0 místo 0.1.0). (2) Lokální UI boxu má v patičce „EMSBOX agent vX.Y.Z" — viditelné před i po přihlášení. (3) Fleet /emsboxy: tlačítko „⬆ update" vedle verze → POST /api/emsboxes/{id}/update-agent (admin, audit) → pending_action=update_agent → agent zapíše /data/update_request → hostový systemd emsbox-update.path spustí emsbox-update (git pull + rebuild + restart, ~3 min; buffer data drží). provision.sh jednotky zakládá automaticky; STARŠÍ boxy (pilot!) je nutné doinstalovat jednorázovým blokem. Login boxu reaguje na Enter (z v0.78.1). Provisioning doc aktualizován (dálkový update z „plán" na „hotovo"). Nasazení: franta + REBUILD BOXU + jednorázová instalace systemd jednotek na pilotu.

## v0.78.1 — opravy reset kanálu + UX. (1) Tlačítko „🔐 reset hesla UI" přesunuto na KONEC řádku fleetu (v v0.78.0 sedělo uprostřed a posunulo sloupce vůči hlavičce). (2) pop_pending_action přepsán z CTE na čitelnou transakci SELECT FOR UPDATE → UPDATE (CTE varianta nebyla testovatelná bez PG a je podezřelá č. 1 z nefunkčního resetu). (3) Logování obou konců kanálu: api „heartbeat box #N: doručena servisní akce X", agent „přijata servisní akce ze serveru: X" — příště je hned vidět, kde se řetěz zastavil. (4) Login obrazovka boxu reaguje na ENTER (onkeydown na poli hesla). Nasazení: franta + REBUILD BOXU.

## v0.78.0 — 🔐 Dálkový reset uživatelského hesla lokálního UI boxu. Fleet /emsboxy: u každého spárovaného boxu tlačítko „reset hesla UI" (s potvrzením) → POST /api/emsboxes/{id}/reset-localui-password (perm admin) → emsbox.pending_action (nový sloupec, migrace) → box si akci vyzvedne s příštím HEARTBEATEM (odpověď heartbeatu nově může nést action; pop je atomický přes CTE FOR UPDATE — doručení právě jednou) → agent smaže /data/localui_auth.json a UI nabídne založení nového hesla. Servisní topadmin heslo se NEMĚNÍ. Audit: event „Reset hesla lokálního UI" s uživatelem. ASGI test endpointu. Mechanismus pending_action je obecný — připravený pro budoucí akce (update_agent apod.). Nasazení: franta + REBUILD BOXU (serverlink+agent).

## v0.77.2 — hotfix tovární Wi-Fi: WPA-PSK vyžaduje heslo min. 8 znaků → „emsbox" (6) NM tiše odmítl (Error: no such connection profile). Heslo tovární sítě změněno na emsbox123 všude (agent, provision.sh, hint v lokálním UI, README, provisioning doc). ensure_factory_wifi nově loguje rc+stderr při selhání (konec tichých pádů). SSID zůstává emsbox. Nasazení: franta (texty) + REBUILD BOXU.

## v0.77.1 — dokumentace: přehledová sekce „EMSBOX — připojení a konfigurace" na začátku README (3 cesty konektivity vč. tovární Wi-Fi, zařízení RTU/TCP, konfigurace přes lokální UI + párování, 6 provozních scénářů, odkazy na provisioning). Jen texty — bez rebuildů.

## Konektivita boxu (3 cesty k internetu)
| Cesta | Jak | Kdy |
|---|---|---|
| 🔌 **LAN kabel** | zapoj — DHCP, jede hned | preferovaná instalace |
| 📶 **Wi-Fi klienta** | lokální UI → Síť → 🔍 sken → vybrat + heslo | kde není kabel |
| 🆘 **Tovární Wi-Fi `emsbox`/`emsbox123`** | zapni hotspot s tímto jménem/heslem na mobilu → box se sám připojí (profil s nízkou prioritou, klientskou síť nikdy nepřebije) | první setup bez LAN, ztracený box |

IP režim Wi-Fi: DHCP (default) nebo pevná IP — v lokálním UI. LAN port je vždy DHCP.

## Zařízení na boxu
- **RS485/Modbus RTU** — USB převodník (FTDI) např. k Solisu (9600 8N1)
- **Modbus TCP / HTTP** — zařízení v místní síti (měniče, TČ, brány)

## Konfigurace
1. **Lokální UI** (`http://<ip-boxu>/`, port 80): heslo uživatele (+ skryté servisní topadmin),
   párovací wizard, síťová administrace, stav čtení. Ochrana heslem, session 30 dní.
2. **Párování:** na teraems → 📦 EMSBOXy → vygenerovat kód → zadat v lokálním UI. Od té chvíle
   box posílá heartbeat (IP, SSID, heslo Wi-Fi za 👁, disk/RAM, stav zařízení) a přijímá povely.
3. **Moduly:** v teraems se modul přiřadí boxu — box ho začne číst a vykonávat povely.

## Scénáře
- **Instalace u klienta (LAN):** kabel → napájení → fleet ukáže nespárovaný box → párování → hotovo.
- **Instalace jen s Wi-Fi:** hotspot `emsbox`/`emsbox123` na mobilu → box naskočí do fleetu → z jeho
  lokálního UI sken + připojení na klientskou síť → hotspot vypnout.
- **Box „zmizel"** (klient vyměnil router): hotspot `emsbox`/`emsbox123` → fleet ukáže novou IP → UI → nová síť.
- **Výpadek internetu:** box čte dál do bufferu, po obnově dohraje; fleet hlásí offline.
- **Přepnutí sítě (Wi-Fi↔LAN):** DNS kontejneru sleduje hosta (mount resolv.conf) — box se chytí sám.
- **Výroba karty:** čisté RPi OS Lite + `emsbox/provision.sh` přes SSH (hostname ze sériáku,
  tovární Wi-Fi, Docker, agent, `emsbox-update`). Malosérie: golden image — viz `docs/EMSBOX-PROVISIONING.md`.
- **Aktualizace:** z teraems fleetu tlačítkem „⬆ update" u verze boxu (nebo `ssh root@box 'emsbox-update'`).

---

# TERA EMS

Univerzální energy management napříč energetickým portfoliem — sledování a (postupně) řízení vyrobené a spotřebované elektrické energie. Stavěno modulárně: jádro drží kanonický model, každý typ zdroje se připojuje přes vlastní adaptér.

Tento repozitář začíná **pilotem jedné domácnosti** (FVE 26 kWp, baterie 52 kWh, dvě Goodwe měniče), ale architektura je od začátku připravená na škálování (viz `docs/architecture.md`).

## v0.77.0 — EMSBOX: Wi-Fi vybavení + tovární síť + provisioning. (1) Lokální UI / Síť: tlačítko „🔍 Najít Wi-Fi sítě" (nmcli rescan+list, unikátní SSID dle signálu, klik předvyplní), zobrazení hesla PŘIPOJENÉ Wi-Fi (nmcli -s psk; UI je za loginem). (2) Heslo Wi-Fi jde nově i v heartbeatu (wifi_psk, sloupec v emsbox tabulce, migrace) a fleet /emsboxes ho ukazuje za „okem" 👁 — servisní scénář. (3) TOVÁRNÍ Wi-Fi: profil emsbox-default (SSID emsbox / heslo emsbox, autoconnect, priorita −10) zakládá agent při startu (ensure_factory_wifi, idempotentní) i provision.sh — záchrana „box zmizel": hotspot na mobilu emsbox/emsbox → box se připojí → IP ve fleetu. (4) emsbox/provision.sh: inicializace čistého RPi OS Lite přes SSH (hostname emsbox-XXXX ze sériáku, NM, Docker, clone+build+run, instaluje /usr/local/bin/emsbox-update pro aktualizace). (5) docs/EMSBOX-PROVISIONING.md: golden image postup, plán dálkových updatů (fáze 2: povel update_agent + host systemd unit; produkčně ghcr.io pull), bezpečnostní poznámky; skryté topadmin heslo beze změny. Oprava z ladění: db heartbeat UPDATE přečíslován ($11–15) po vložení wifi_psk. Nasazení: franta + REBUILD BOXU.

## v0.76.2 — IGFOL-F: pojmenovaný alarm + samoléčba + trend pro servis. (1) Notifikace nyní „⚠ Solis alarm IGFOL-F (1019)" s popisem poruchy sledování síťového proudu (33095=4121; rozluštěno dle oficiálního protokolu Appendix II, potvrzeno alarm logem displeje). (2) 🩹 Samoléčba: drží-li modul force a měnič spadne do 4121, collector provede stop→re-force s parametry posledního force povelu (source=self-heal, audit ve frontě), max 1× za 15 min; POUZE s modules.params.self_heal_igfol=true — per-modul checkbox v řádku Zdroje řízení (endpoint PUT /api/control/modules/{id}/self-heal, audit do events). Poruchu neopravuje — drží řízení v chodu do zásahu servisu. (3) Diagnostika: denní počty vzorků 4121 za 14 dní (trend „roste to" pro servis; po opravě ověří účinek). Kontext: LAN stick zcela odpojen a četnost přesto roste + noční epizody bez zátěže → ukazuje na FW/HW proudové regulace, urgence servisu. Nasazení: jen franta (adaptér beze změny — box rebuild NENÍ potřeba). SQL pro pilota: zapnout self-heal na dave-home-solis.

## v0.76.1 — hotfix: KeyError UNIT_OF u nových metrik (box přestal číst Solis: „🔴 nečte · Metric.INVERTER_STATE"). Zápis jednotek do UNIT_OF ve v0.76.0 se tiše nechytil (hlavička slovníku má typovou anotaci `UNIT_OF: dict[Metric, str] = {`, replace mířil na holé `UNIT_OF = {` — bez assertu, opět). Doplněno s assertem + runtime regres na Measurement s UNIT_OF lookupem obou metrik. Rebuild franta i BOX.

## v0.76.0 — Trvalé sledování stavu a chyb měniče (Solis). Adaptér čte s každým pollem BLOCK_STATE (33095..33124): metrika inverter_state (stavové slovo; 4121 = interní override — měnič ignoruje force a trickle-nabíjí ~1,4 kW; empiricky doloženo v noci/ráno/poledne/večer, i mimo interní Time-Charging okno a po jeho vynulování → případ pro výrobce) a inverter_fault (první nenulový z 33116–33121; nenulové se logují warningem s celým polem). Collector: tick_inverter_state à 60 s — při 4121 event „⚠ Měnič v interním override stavu" + notifikace (cooldown 30 min/modul), zotavení do logu. Diagnostika modulu: nová červená sekce „Epizody interního stavu (≠15)" s časy — mapa epizod pro servis/výrobce se od teď kreslí SAMA (nahrazuje ruční bash logger). Kontext: interní nabíjecí okno segmentu (22–08, 2,61 A) vynulováno zápisem 43143–46=0 (43140 RO přes Modbus), přesto 4121 v 03:51 → segment nebyl jediný spouštěč. Nasazení: franta + REBUILD BOXU (sdílený adaptér).

## v0.75.3 — diagnostický povel read_input (Solis „mikroskop"). Nový povel čte INPUT registry (33xxx: stavy, alarmy, BMS proudové limity) přes povelový kanál — umožňuje DIFF metodu: sejmout bloky ve stavu „vybíjí naplno" vs. „škrtí" a rozdílové registry pojmenují interní limiter měniče (dnešní případ: force 43135=2 drží, poke OK à 4 min s readbacky, a výkon přesto eroduje 9→2→0 kW ≈ dům−2÷4 kW → limiter uvnitř). Dispatch +read_input, adaptér read_input (to_thread, chybové stavy). Bonus: 43129 (force discharge power) doplněn do CONTROL_REGISTERS — v read_controls dosud chyběl. Test: dispatch→adapter routing s fake klientem. Nasazení: franta build api+collector, BOX rebuild (sdílený dispatch/adaptér!).

## v0.75.2 — hotfix diagnostiky: 404 na /diagnostics stránce. Router modulů má prefix /api/admin → endpoint vznikl na /api/admin/modules/{id}/diagnostics, ale frontend volal /api/modules/... Ověřeno ASGI testem (404 vs. 401). Oprava cesty v api.js. Pozn. z ladění: app.routes obsahuje _IncludedRouter obaly bez .path — kontrola registrace přes app.routes je nespolehlivá, používat ASGI request.

## v0.75.1 — doplněn odkaz 🔬 Diagnostika na stránce Moduly (patch v0.75.0 se tiše nechytil — replace bez assertu; string tlačítka měl jiný style atribut). „Not Found" na /diagnostics/... při nasazené v0.75.0 = stará JS cache prohlížeče (SPA routa je nová) → Ctrl+Shift+R. Ponaučení do procesu: každý str.replace v JSX končí assertem.

## v0.75.0 — 🔬 Diagnostika modulu (nová stránka /diagnostics/{id}; odkazy 🔬 z panelu Řízení i ze stránky Moduly). Karty: DOSTUPNOST ČTENÍ (pokrytí minut vzorky v okně 6 h–7 dní, barevně ≥99/≥95/<95 %), počet VÝPADKŮ >2 min, STAV ŘÍZENÍ (action/source/od kdy + per-modul zdroje), 📦 EMSBOX pohled (status, heartbeat, per-zařízení ok/error/via z heartbeat_devices). Tabulky: výpadky od–do–trvání (>10 min červeně; popsáno poctivě „komunikace NEBO restart"), čerstvost všech metrik (⚠ >5 min), TIMELINE POVELŮ (posledních 30: čas, povel, zdroj, stav, latence enqueue→execute, důvod/výsledek) s poznámkou „prázdná timeline + měnící se chování měniče = zásah přichází ODJINUD" — přesný nástroj na dnešní případ ping-pong nabíjení (fronta prázdná, automation_rules neexistují → původce je uvnitř měniče/SolisCloud, patří do vyšetřovacího chatu). Endpoint GET /api/modules/{id}/diagnostics?hours= (perm read) — vše z DB, na zařízení nesahá. Auto-obnova 30 s.

## v0.74.1 — hotfix ukládání zdrojů řízení: setControlSources posílal tělo přes JSON.stringify, ale request helper stringify dělá sám → server dostal string → 422 → hláška „[object Object]" (detail 422 je pole objektů). Oprava: tělo objektem + request nově každý nestringový detail serializuje (čitelné chyby všude). Kontrola: v api.js žádný další výskyt dvojitého stringify. Jen rebuild webu.

## v0.74.0 — Per-modul vypínače zdrojů řízení. Na stránce Řízení má každý Solis panel řádek „Zdroje řízení" se třemi zatržítky: 🧠 chytré řízení · ⏰ časový plán · ⚡ spot pravidla (ruční povely jdou VŽDY — nejsou zdroj, to je uživatel). Chování: vypnutý zdroj modul ignoruje; má-li modul aktivní force od vypnutého zdroje, collector ho JEDNOU uvolní stopem („zdroje řízení pro modul vypnuty") a dál na něj nesahá; při vypnutém ⏰ a zapnutém 🧠 řídí planner i uvnitř oken pravidel (a naopak). Uloženo v modules.params.control_sources (JSONB merge — needituje zbytek params), API PUT /api/control/modules/{id}/control-sources s auditem do events (výčet zapnutých zdrojů + uživatel) a notifikací. Enforcement: tick_planner přes čisté funkce pick_control/should_release (unit testy 12 kombinací vč. uvolnění), spot engine (automation.evaluate_all) vypnuté moduly přeskakuje. controlModules API vrací control_sources → UI stav přežije reload. Výchozí: vše zapnuto (beze změny chování, dokud uživatel nevypne).

## v0.73.1 — Opravy dle PLANNER-GRIDCHARGE-FIX-BRIEF §3.1+3.2. (3.1) set_force uklízí výkonové registry: stop nuluje 43135 + 43129 + 43136 (dřív visel výkon — reziduum 43136=734 po stopu ze 6. 9. tiše nabíjelo ~1 kW ze sítě, hypotéza D vyšetřování); start force navíc nuluje protisměrný výkonový registr. Platí pro VŠECHNY cesty (planner/schedule/ruční/winddown/box — všichni jdou přes set_force). Testy: stop→3 zápisy, charge→čistí 43129, discharge→čistí 43136. (3.2) Nový flag planner_config.grid_charge_enabled (BOOLEAN DEFAULT TRUE, auto-migrace): podmíněny OBĚ větve charge_grid v core.plan („dofoukni levně" i „levné okno"); větev záporné ceny (neg_price_pull) flagem ZATÍM nedotčena — čeká na rozhodnutí Davida (brief návrh: neřídit, záporná cena = placené odebírání). UI karta 🧠 Chytré řízení: přepínač „🔌 nabíjet ze sítě při levném spotu" s tooltipem (ukazuje import_price_ceiling_czk); změna flagu se audituje do events (uživatel + stav) s notifikací. Testy: plan s flagem False neobsahuje žádné charge_grid. Pozn. k §4: po nasazení vrátit priority_order a import_price_ceiling_czk na originály a vypnutí řešit flagem (SQL v deploy bloku).

## v0.73.0 — Export dat z grafů do Excelu. Každý graf má vpravo nahoře ikonku ⬇ — stáhne .xlsx (SheetJS) s daty AKTUÁLNÍHO zobrazení: MultiChart (přehledový graf dashboardu) exportuje JEN viditelné série (řady skryté klikem v legendě se do souboru nedostanou) v aktuálním časovém okně; TimeChart (detail veličiny) aktuální okno a jednotku; 🌡️ Teploty AKU všechny kreslené nádrže+okolí ve zvoleném rozsahu; SPOT křivka sloty zvoleného okna (čas od, Kč/MWh); predikční graf výrobu avg/min/max, spotřebu, cenu nákupu a SoC plán; 🌀 TČ teploty (nádrž/topná/cíl/venkovní) i denní sloupce (kWh topení/TUV/celkem + COP). Sloupce nesou české hlavičky s jednotkami, čas v místním formátu, název souboru s datem. Nová závislost xlsx v package.json → PRVNÍ build weba přeinstaluje npm vrstvu (~3 min), další už z cache. Sdílené: utils/exportXlsx.js (mergeSeriesRows dle timestampů), components/ExportBtn.jsx.

## v0.72.9 — dvě UX/logické opravy z pilotního provisioning testu. (1) Box po spárování zmizí z „nespárovaných" OKAMŽITĚ: heartbeat nese fingerprint a server jím smaže announce záznam (dřív visel do 10min TTL → box byl v obou tabulkách); agent navíc announce-uje jen když neexistují credentials (dvojitá pojistka i pro stavový lag). (2) Lokální UI: „🌐 Nastavení sítě" je SAMOSTATNÁ obrazovka otevíraná tlačítkem ze stavovky — kreslí se jednou, obnova jen ručním ↻; pomalé iw/ip sondy tak nejedou v 5s auto-refresh smyčce (stavovka se překresluje jen v hlavním pohledu, view router). Interval loadNet odstraněn. Server: build api; box: rebuild image.

## v0.72.8 — hotfix _sysinfo na boxech s Wi-Fi: kolize jmen — čtení `iw dev <if> link` přepisovalo proměnnou `out` (výsledný dict) stdout stringem → `'str' object does not support item assignment` → padal announce I heartbeat (sdílejí _sysinfo); sandbox bez wifi rozhraní větev nikdy netestoval. Proměnná přejmenována (iw_out) + regres test s mockovaným wifi prostředím (glob/isdir/open/subprocess) vynucuje wifi větev a ověřuje ssid. Jen rebuild image na boxu.

## v0.72.7 — hotfix announce: asyncio.create_task bez držené reference → garbage collector smyčku tiše zabil (box se po startu párkrát ohlásil a pak zmizel z přehledu nespárovaných). Task referenci drží state["_announce_task"]; selhání announce se nově loguje warningem (throttle 10 min) místo tichého pass. Ve frontě navazuje: box při opakovaném 401 heartbeatu (server ho odpojil) sám zahodí credentials a přejde do párovacího/announce režimu — zatím ruční. Jen rebuild image na boxu.

## v0.72.6 — hotfix lokálního UI: po odeslání hesla/párování stránka „nereagovala". Guard z v0.72.4 (nepřepisovat rozepsané formuláře) blokoval i explicitní překreslení po úspěšné akci — heslo se uložilo, ale UI zůstalo viset na formuláři. Oprava: render(force) — akce volají render(true) (a čistí pole), auto-refresh tick jede s render(false) a guard respektuje. Kontroly: node --check + přítomnost force volání. Jen rebuild image na boxu.

## v0.72.5 — KONEC pomalých buildů webu (10 min → ~15 s). Příčina: release proces bumpoval verzi ve web/package.json → Docker COPY vrstva se změnila → npm cache vrstva se zahodila → plná instalace při KAŽDÉM deployi; navíc package-lock.json verzi nebumpoval → `npm ci` padal na nesouladu name/version a Dockerfile fallbackoval na ještě pomalejší `npm install`. Oprava: verze ve web/package.json ZMRAŽENA na 0.0.0 (UI ji nikde nepoužívá — verze aplikace žije v pyproject.toml/ems/__init__.py a servíruje ji API), lock srovnán, release proces web/package.json už NIKDY nemění. npm vrstva se od teď přebuilduje jen při skutečné změně závislostí. První build po této verzi je naposledy pomalý (package.json se mění na 0.0.0), pak už trvale rychlé.

## v0.72.4 — hotfix lokálního UI: auto-refresh (render à 5 s) přepisoval formuláře uprostřed psaní — heslo i párovací kód „mizely". Guard: render se přeskočí, dokud má fokus INPUT/SELECT/TEXTAREA nebo je v #app rozepsané jakékoli pole; po odeslání formuláře refresh normálně pokračuje. Jen rebuild image na boxu.

## v0.72.3 — hotfix lokálního UI boxu: SyntaxError „Identifier 'a' has already been declared" (v0.72.2 přidal do render() `let a` pro auth-state, ale funkce už měla `const a` pro app element → parser celý inline skript odmítl a stránka visela na „načítám…"). Auth proměnná přejmenována na `auth`. Nově se inline JS kontroluje i syntakticky přes `node --check` v testech, aby parse chyba už neprošla. Jen rebuild image na boxu.

## v0.72.2 — Lokální UI boxu: heslo + administrace sítě; oprava detekce SSID. (1) SSID nově primárně z OVLADAČE přes `iw dev <if> link` (config soubory jen fallback vč. wpa_supplicant-*.conf per-interface) — opravuje boxy na Wi-Fi hlášené jako LAN. (2) OCHRANA HESLEM: při prvním otevření lokálního UI se nastaví heslo boxu (min 6 znaků, sha256 v /data/localui_auth.json, session cookie 30 dní); chráněné je vše (status, párování, síť). Master heslo topadmin z env EMSBOX_TOPADMIN (výchozí dle zadání) projde vždy a umí heslo resetovat. (3) Karta „🌐 Síť": výpis rozhraní (📶/🔌, stav, SSID, IP), připojení k Wi-Fi (SSID+heslo), IP režim Wi-Fi DHCP/Pevná (adresa CIDR, brána, DNS) — LAN port zůstává VŽDY DHCP. Konfigurace jde přes nmcli → host NetworkManager (Bookworm): kontejner potřebuje mount /run/dbus/system_bus_socket; bez něj je síť jen ke čtení (501 se srozumitelnou hláškou). Dockerfile: +iw, iproute2, network-manager. Testy: kompletní auth flow (first-run, 401/403, topadmin, reset), network pod auth, 501 bez NM, _run toleruje chybějící binárky.

## v0.72.1 — Přehled EMSBOXů rozšířen: hostname, síť (📶 SSID / 🔌 LAN), disk (použito/celkem · volno) a RAM u SPÁROVANÝCH i NESPÁROVANÝCH boxů; řádek s < 10 GB volného místa svítí ČERVENĚ (+ tooltip). Agent _sysinfo: hostname a SSID čte z hostu přes ro mount /etc→/host/etc (wpa_supplicant.conf i NetworkManager profily — POUZE ssid, heslo Wi-Fi se ZÁMĚRNĚ nikdy neposílá ani neukládá: je to klíč do sítě klienta; zobrazitelné bude časem jen lokálně na boxu po admin ověření), disk z /data (= disk hostu přes volume), RAM z /proc/meminfo (host kernel). Heartbeat i announce nesou sysinfo; emsbox tabulka +6 sloupců, unpaired čte z hw JSONB. Docker run boxu nově s `-v /etc:/host/etc:ro`. Deploy standard AKTUALIZOVÁN: build BEZ --no-cache (npm vrstva se cachuje, web build ~15 s; --no-cache byl omyl řešící ve skutečnosti nginx IP cache, kterou řeší recreate trojice).

## v0.72.0 — Přehled flotily „📦 EMSBOXy" (nová stránka v menu). Horní tabulka: všechny SPÁROVANÉ boxy napříč lokalitami — stav, lokalita, heartbeat/ingest, VEŘEJNÁ IP (server ji bere z X-Forwarded-For heartbeatu), PRIVÁTNÍ IP (box ji posílá v heartbeatu; klikací → otevře lokální UI boxu ze stejné sítě), buffer, drift, verze. Dolní tabulka: ZAPNUTÉ NESPÁROVANÉ boxy — nespárovaný agent se nově sám ohlašuje public endpointem POST /api/emsbox/announce à 60 s (otisk HW z /etc/machine-id, privátní IP, verze; veřejnou doplní server; TTL 7 dní, v přehledu čerstvé <10 min). Scénář: flashneš image, zapneš u klienta, box se objeví v přehledu i s IP → Lokality → kód → spárováno. Schéma: emsbox.public_ip/private_ip + tabulka emsbox_announce. Agent: _private_ip (UDP trik), _fingerprint (machine-id/MAC), announce_loop jen dokud není spárováno, private_ip v heartbeatu.

## v0.71.1 — Stavovka EMSBOXu: transport per zařízení + detekce RS485 adaptérů. U každého zařízení řádek „↳ RS485 /dev/ttyUSB0 @9600" / „TCP host:port" / „HTTP" (z configu). Nová karta „Sériové porty (RS485)": glob /dev/ttyUSB*+ttyACM*+/dev/serial/by-id (dedup přes realpath), u každého 🟢/🔴 přístupnost (R/W) a by-id název čipu; když kontejner žádný port nevidí, hláška připomene --device mapping. Montér tak u klienta na mobilu hned vidí, jestli box převodník detekoval a po čem které zařízení komunikuje. Test přes ASGI (via formát, serial_ports pole, karta v HTML). RS485 čtení Solisu na pilotu POTVRZENO v provozu.

## v0.71.0 — Modbus RTU (RS485) transport pro EMSBOX. Solis adaptér umí ModbusSerialClient: nové parametry serial_port (má přednost před TCP), baudrate (9600), parity (N), stopbits (1), bytesize (8) — registrová mapa i veškerá logika (per-pack směr, force povely, readback) beze změny, mění se jen doprava. Agent modbus_rtu už neodmítá (serializaci čtení×povelů na portu řeší stávající _io_lock; VÍC zařízení na jedné sběrnici = další fáze s per-port lockem). UI Moduly: při Připojení přes EMSBOX nový select „Transport na boxu" (Modbus TCP stick / Modbus RTU RS485) + RTU pole (sériový port — doporučeno /dev/serial/by-id/…, baud, parita, stop); select boxů ukazuje #id a 🔴 u offline. Dockerfile: pyserial. DŮLEŽITÉ provozní: RS485 sběrnice smí mít JEDNOHO mastera — LAN stick nesmí viset na stejném COM paralelně s převodníkem; kontejner potřebuje --device mapping sériáku. Testy: build_adapter s RTU parametry (serial_port přednost, unit remap).

## v0.70.3 — Okamžité převzetí configu boxem (≤ ~10 s místo 5 min). Povelový kanál (poll à 5 s) nese v odpovědi config_etag (builder configu vyčleněn do build_config, sdílí ho /config i /commands); agent při změně etagu okamžitě stáhne config + reconcile. 5min config poll zůstává jako fallback. Přiřazení/odebrání zařízení v Modulech se tak na boxu projeví do ~10 sekund. Test: etag trigger → refresh+reconcile. Force test na ostrém střídači PROŠEL (povel #3819 force_discharge: zápis 43129=200 + 43135=2 s readbackem, výsledek na server, „přes EMSBOX" v auditu) — milník varianty B uzavřen.

## v0.70.2 — EMSBOX identita z obou stran. Stavovka boxu nově ukazuje „<jméno boxu> · lokalita <název> · box #<id> · <server>" (jméno+lokalita jdou boxu v config payloadu; pair response je vrací taky). Karta 📦 na teraems ukazuje #id vedle jména. Při více boxech je tak párování jednoznačné oběma směry — na boxu vidíš, do které lokality patří, na serveru vidíš, které #id máš v ruce.

## v0.70.1 — OPRAVA znaménka battery_power při asymetrii packů (Solis). Projev 3.9. večer: schéma „nabíjí 4,3 kW" u reálně vybíjející baterie (grid ~60 W byl přitom SPRÁVNĚ — self-use fungoval; falešná diagnóza mrtvého elektroměru stažena). Příčina nalezena živými sondami: směrový registr je PER-PACK — 33135 patří B1 a nově ověřený 34291 B2 (34291=1 při vybíjení B2; proud 34290 je magnituda jako u B1). Adaptér dřív znaménkoval OBA packy směrem B1 → když B1 stál (proud 0, směr 0=nabíjí) a pracoval jen B2, celkový výkon dostal špatné znaménko. V poledne (oba packy vybíjely) chyba nevznikala — projevovala se jen při asymetrii. Oprava: BATTERY_PACKS[2] má direction (34291, u16), BLOCK_BAT2 rozšířen na (34275,17), per-pack znaménko z vlastního směrového registru (fallback na druhý pack jen když vlastní chybí). Nový SANITY GUARD _soc_guard: když znaménko výkonu ≥800 W nesedí s trendem SoC (Δ>1 % za ≥10 min proti směru), loguje WARNING (žádné tiché otáčení) s cooldownem 10 min. Testy: B1 klid + B2 vybíjí → záporný součet; guard varuje v obou špatných směrech a mlčí při korektním stavu. Pozn.: EMSBOX agent sdílí adaptér — až se Pi vrátí, git pull + rebuild image, ať má opravu taky.

## v0.70.0 — POVELOVÝ KANÁL PŘES EMSBOX (varianta B jádro). Důvod: Solis LAN stick drží jen 1 Modbus spojení — „box čte + franta řídí" se na sticku pralo (timeouty). Řešení: na střídači je JEDINÝ klient = box, který čte i vykonává povely. (1) dispatch_command vytažen do ems/control/dispatch.py (bez DB závislostí, sdílený kolektor+agent; kolektor importuje, chování beze změny). (2) Franta reconcile moduly s emsbox_id NEPŘIPOJUJE vůbec (control-only režim z v0.69.2 odstraněn) → process_queue je ignoruje, povely čekají na box. (3) Nové box endpointy: GET /api/ingest/v1/commands — pending povely modulů boxu, povely starší 15 min server rovnou zneplatní („expiroval — box byl offline", stará force okna nesmí ožít po výpadku); POST /command-result — complete + pro force/stop/spiral zrcadlí process_queue (set_state se source/username + notifikace events s „· přes EMSBOX"). (4) Agent: command_loop à 5 s (get→dispatch→result), asyncio IO-lock serializuje čtení×povel na sdíleném spojení, gather rozšířen. Testy: vykonání povelu + výsledek, nepřipojený modul → fail výsledek; import smoke všech tří vstupů. Latence povelu ≤ ~5 s (planner tick je pomalejší, prakticky bez rozdílu). Enqueue strana (planner, ruční tlačítka, spot) beze změny — jen se povel vykoná na boxu.

## v0.69.4 — EMSBOX Dockerfile fix: chybějící pyyaml. Solis adaptér importuje yaml → na boxu „No module named 'yaml'" (stavovka boxu chybu hezky ukázala — retry z v0.69.3 fungoval, hlásil ji každý tick). Do agent image přidán pyyaml; audit importů adaptérů potvrdil, že jiná externí závislost nechybí (zbytek stdlib + httpx/pymodbus/pydantic). Jen rebuild image na boxu, server beze změny.

## v0.69.3 — EMSBOX agent fix: retry připojení zařízení. Chyba: _reconcile se volal jen při ZMĚNĚ configu (ETag 200) — když připojení zařízení v ten moment selhalo (např. Solis datalogger drží jen 1 spojení a zrovna ho měl franta), retry „příště" nikdy nepřišel (další ticky = 304 → nic). Oprava: config_loop volá _reconcile každý tick (300 s) i při 304 → nepřipojená zařízení se zkoušejí znovu; úspěšné připojení maže error stav. Log „retry za config tick". Bonus: collector log „Modul přenastaven za běhu" nyní ukazuje „(jen povely — čte EMSBOX)" u control-only režimu.

## v0.69.2 — KRITICKÁ OPRAVA řízení při čtení přes EMSBOX (zachyceno PŘED nasazením na ostrý Solis, díky dotazu Davida). Problém: process_queue vykonává povely jen pro moduly v `active` (připojené adaptéry) — a v0.67.0 moduly s emsbox_id z reconcile úplně vyřadil ⇒ po přepnutí Solisu na box by povely planneru (force_charge/discharge, spot okna) zůstaly VISET VE FRONTĚ a řízení by přestalo fungovat. Oprava: filtr přesunut z list_enabled_reads (vrací zase vše) do reconcile — modul za boxem S params.control_enabled se připojuje v režimu CONTROL-ONLY (adaptér drží spojení, poll_device ho NEČTE — data posílá box, povely jdou dál přímo z franty; v logu „jen povely — čte EMSBOX"); modul za boxem BEZ control_enabled se nepřipojuje vůbec. Přepnutí režimu je součást module sig → změna emsbox_id se projeví reconnectem za běhu. Testy: box+control → control_only=True a nečte se, box bez control → mimo active, návrat na přímé čtení → plný režim; process_queue vidí control-only moduly. Grafy ověřeny už dřív: ingest píše do samples se stejným device_id/metrikami, quality DEFAULT 'good' — grafy, aggregate-now, podmínky plánu i billing jedou beze změny (latence dat ~30–60 s). hp_telemetry pipeline zůstává jen na frantovi → Stiebel nepřepínat na box.

## v0.69.1 — Moduly: UI volba „Připojení: přímo (server) / 📦 přes EMSBOX". Nový GET /api/emsboxes (všechny boxy + název lokality), Module model nese emsbox_id/transport_params (list je vrací). V editaci modulu select Připojení — volba boxu uloží emsbox_id + transport_params {transport: modbus_tcp} (RTU parametry přijdou s RTU fází); „přímo" pošle emsbox_id=-1 → NULL. Seznam modulů ukazuje 📦 badge u modulů čtených boxem. Přepnutí je živé bez restartů: serverový kolektor modul do ~30 s pustí (list_enabled_reads ho přestane vracet → reconcile odpojí), box si ho do 5 min stáhne configem (ETag) a začne číst; zpět to funguje stejně obráceně. POZOR pilot: řízení (planner povely do Solisu) jde zatím VŽDY přímo z franty — na společné LAN to funguje (box čte, franta píše = 2 TCP klienti na střídači), u vzdálených klientů bude řízení řešit povelový kanál (fáze varianta B).

## v0.69.0 — EMSBOX: LOKÁLNÍ WEB UI s párovacím wizardem (§8 krok 5 předsunut — párování z mobilu jako u klienta, box je bez displeje). Agent kontejner teď běží VŽDY a servíruje na portu 80 (EMSBOX_HTTP_PORT) mobilní stránku: nespárováno → wizard (server předvyplněn teraems.com + pole na 8znakový kód, normalizace mezer/velikosti) → POST /api/pair → credentials + START agent smyček ZA BĚHU (žádný restart); spárováno → stavovka: online/offline (offline = „sbírám do bufferu"), buffer řádky + stáří, poslední sync, uptime, seznam zařízení s 🟢/🔴 a časem posledního čtení, tlačítko „Odpárovat" (stop smyček + smazání credentials → zpět wizard). Agent nese online/last_sync stav (sync i heartbeat ho aktualizují). CLI pair zůstává pro servis. Dockerfile + fastapi/uvicorn. Integrační test: wizard→pair→status→unpair přes ASGI. HTTPS (caddy tls internal) a mDNS emsbox-XXXX.local = další fáze — zatím http://<ip-boxu>/. Server beze změn (deploy na frantovi jen kvůli commit+push, kontejnery netřeba rebuildovat).

## v0.68.0 — EMSBOX agent (skeleton, §8 krok 3). Nový top-level balík emsbox/ ve stejném repu (sdílené ems.adapters — adaptéry se neduplikují). Komponenty: (1) agent/buffer.py — SQLite WAL store-and-forward (insert v transakci per cyklus, next_batch NEJNOVĚJŠÍ NAPŘED dle §5, ack = delete, VACUUM 1×/den, stats pro heartbeat); (2) agent/serverlink.py — httpx: pair (public), config s ETag/304, telemetry (batch_id uuid per pokus), heartbeat; credentials /data/credentials.json chmod 600; (3) agent/main.py — smyčky: config refresh 300 s (cache na disku → offline provoz), poll 30 s přes SDÍLENOU factory build_adapter (transport modbus_tcp/http; modbus_rtu vědomě NotImplemented → další fáze), sync max 1 batch/s s backoffem 5 s→5 min + jitter, heartbeat 60 s s per-device stavy čtení + disk_free; CLI: `python -m emsbox.agent pair --code XXX` / `run`. (4) emsbox/Dockerfile (python:3.12-slim, multi-arch ready, build z kořene repa) + docker-compose.yml (network_mode host, volume /data, restart unless-stopped). Server tweak: config endpoint nese device_type (agent staví Device správného typu). Testy: buffer (newest-first/ack/stats), poll s mock adaptérem přes sdílenou factory (7 metrik), RTU odmítnut. Další fáze: modbus_rtu transport, lokální web UI s párovacím wizardem (box je bez displeje — UI servíruje do prohlížeče na LAN), povelový kanál pro řízení (varianta B).

## v0.67.1 — EMSBOX: UI karta v Lokalitách (§6 UI / §8 krok 2, první část). V kartě lokality nová sekce „📦 EMSBOX": seznam boxů se stavem 🟢/🟡/🔴, heartbeat/ingest („před X min"), buffer (řádky + stáří nejstaršího), drift hodin (červeně > 60 s), verze agenta, tlačítko Odpojit (disable + moduly zpět na přímé čtení). „+ Přidat EMSBOX" → zobrazí PÁROVACÍ KÓD (8 znaků, 1 h) k opsání do lokálního UI boxu. Sbalená sekce „🔔 Alerty": tabulka pravidel (rozsah/cíl/druh/práh/on-off/smazat) + formulář nového pravidla (locality|emsbox|device, offline/porucha/drift/buffer, práh v min). Auto-refresh 30 s. POZN. stavu projektu: box-side agent a lokální web UI boxu (§8 kroky 3–5) ZATÍM NEEXISTUJÍ — kód se teď dá vygenerovat, ale není ho kam zadat; agent je další fáze (varianta B potvrzena: sběr + řízení, povelový kanál v druhém kroku).

## v0.67.0 — EMSBOX (edge gateway): serverová část (brief docs/EMSBOX-BRIEF.md §6, kroky 1+2+evaluátor). (1) SCHÉMA: emsbox (token_hash sha256 vysokoentropního tokenu 'ebx<id>.<secret>', heartbeat stav, drift, buffer, heartbeat_devices), emsbox_pairing_codes (8 znaků, 1 h, jednorázové), ingest_batches (idempotence, TTL 7 dní), alert_rules + alert_events; modules.emsbox_id + modules.transport_params (ALTER IF NOT EXISTS, ModuleUpdate je umí, emsbox_id=-1 → NULL = zpět na přímé čtení). (2) INGEST API mimo uživatelský JWT (box_auth dependency, HTTPBearer): POST /api/ingest/v1/telemetry — batch idempotence (duplicitní batch_id = no-op), řádková dedup ANTI-JOINEM (samples nemá unique constraint a migrace unique indexu na živé hypertable je riziková), bezpečnost: přijímá jen device_uid modulů daného boxu, max 1000 řádků; POST /heartbeat — buffer/drift (server počítá z box_time)/per-device stavy → emsbox řádek. (3) PÁROVÁNÍ POST /api/emsbox/pair (public+kód → box_id+token, token se vrací jen jednou) + GET /api/emsbox/{id}/config s ETag/304 (devices: device_uid=module id, adapter, transport z transport_params, merge params, poll_s; server = zdroj pravdy). CRUD: /api/localities/{id}/emsboxes (POST → párovací kód), DELETE /api/emsbox/{id} (disable + odpojení modulů), /alert-rules CRUD s validací. (4) EVALUÁTOR (collector à 60 s, tick_alerts): box offline (stale heartbeat > threshold) = JEDEN alert za box; POTLAČENÍ BOUŘE — moduly za offline boxem se v device/locality pravidlech přeskakují (a jejich pravidla se během bouře ani nezavírají); device offline přímé (max(time) ze samples) vs. za boxem (heartbeat ok=false); rtc_drift (>60 s) a buffer_high; anti-flap hystereze ok_since ≥ 2× threshold; mail cooldown 6 h per pravidlo; recovery mail s počtem dohraných řádků (ingest je přičítá do otevřeného offline eventu). Vše přes stávající SMTP (notify.email). (5) KOLEKTOR přeskakuje moduly s emsbox_id (list_enabled_reads WHERE emsbox_id IS NULL). (6) Continuous aggregates: OVĚŘENO — v systému ŽÁDNÉ nejsou (agregace on-the-fly SQL), zpětné dohrání měsíce dat je bezpečné z principu; kdyby CA v budoucnu přibyly, refresh start_offset musí být ≥ 35 dní. Integrační test evaluátoru (bouře, jeden alert/box, hystereze, recovery) + testy tokenu. Box-side agent (§8 krok 3+) = další fáze.

## v0.66.0 — Schéma toku: skutečný stav eWeLink zařízení i při sepnutí MIMO TERA EMS. Nový POST /api/outputs/sync-ewelink: jedním voláním ewelink.list_devices() načte stavy všech zařízení (switch/online/power), u výstupů kind=ewelink srovná is_on s realitou (rozdíl → set_state s decision „sync: stav z eWeLinku") a vrátí mapu deviceid→{on, online, power_w}. Serverový throttle 100 s (cache) — víc otevřených schémat/uživatelů sdílí jeden dotaz, portál se nezahlcuje. Frontend: sync se volá při otevření schématu / F5 (mount) a pak každé 2 min POUZE dokud je schéma vidět (modal nebo 👁 trvale) — mimo něj se nic nedotazuje. Bonus: u Sonoff POW se na hraně kreslí REÁLNÝ příkon z eWeLinku (kW) místo nominálu; uzel ukazuje „offline", když je zařízení nedostupné.

## v0.65.2 — Fix přepínání mobil/desktop schématu: matchMedia „change" event se v některých scénářích (devtools emulace, návrat okna na plnou šířku) nespustil → mobilní layout zůstal viset. Nahrazeno window resize + orientationchange listenerem s přímým vyhodnocením innerWidth <= 640 při každé změně — přepíná spolehlivě oběma směry. Čistě frontend.

## v0.65.1 — Schéma toku: MOBILNÍ layout (~3× větší text i ikony). Do 640 px šířky (matchMedia, reaguje i na otočení) se místo širokého desktopového schématu (viewBox 760) kreslí VERTIKÁLNÍ mobilní varianta: viewBox 400 (2× větší jednotka na px) + multiplikátor m=1.5 na všech písmech, ikonách, tloušťkách čar a šipkách (FlowNode/FlowEdge dostaly prop m) ⇒ výsledně ~3× větší prvky. Rozložení na výšku: ☀️ FVE + 🗼 Distribuce nahoře vedle sebe → 🏠 Dům → 🔋 Baterie (velký box s pod-boxy B1/B2, větší fonty) + 🌀 TČ vedle → spotřebiče dole; hrany a popisky výkonů přepočítané pro vertikální tok. Desktop beze změny.

## v0.65.0 — Schéma toku: detailní box baterií + trvalé zobrazení per uživatel. (1) Box „🔋 Baterie celkem" zvětšen: souhrnný SoC + proužek + stav nabíjí/vybíjí, a POD-BOXY B1/B2 pro jednotlivé packy (SoC % + ▲/▼ výkon kW; kreslí se jen packy s daty — battery_soc_1/2, battery_power_1/2 nově v aggregate-now, DISTINCT ON latest, SoC AVG). (2) U tlačítka „⚡ schéma toku energie" ikonka 👁 + checkbox bez textu: zaškrtnuto = schéma se vykresluje TRVALE pod souhrnem lokality (inline panel, ne modal; tlačítko pak modal neotvírá). Volba je NAPÁROVANÁ NA UŽIVATELE: nový sloupec users.ui_prefs JSONB + GET/PUT /api/auth/me/prefs (mělké jsonb || merge, klienti posílají jen měněné klíče) — funguje napříč zařízeními, per lokalita (prefs.flow_pinned{locId:bool}). EnergyFlow má inline režim (stejný obsah bez overlay/✕).

## v0.64.5 — UI drobnost: tlačítko u lokality na dashboardu přejmenováno z „⚡ tok" na „⚡ schéma toku energie". Čistě frontend.

## v0.64.4 — TČ: samostatná stránka + uzel v ⚡ toku (§10 body 3+4 briefu, bez samokalibrace a billing řádku — viz níže). (1) Nová stránka „🌀 TČ" v hlavní navigaci (route /heatpump, výběr lokality když jich je víc, rozsahy 24h/48h/7 dní/31 dní): graf teplot — aku (508) žlutě, buffer+set zeleně (set čárkovaně), venkovní na PRAVÉ ose šedě čárkovaně, PODBARVENÍ běhů kompresoru z hp_runs barvou dle režimu (topení/TUV/odtávání), hover tooltip s hodnotami; denní sloupce el. spotřeby (stack topení/TUV) + COP jako fialový bod na druhé ose; tabulka historie spínání (start/konec/délka/režim/T venk./⚡kWh/🔥kWh, běžící běh ● zeleně), refresh 60 s. Endpoint /heat-pump/series?hours (5min buckety avg teplot + max kompresoru). (2) Diagram ⚡ tok: uzel „🌀 Tepelné čerpadlo" (tyrkys #39c5cf) mezi Dům a spotřebiče — při běhu animovaná hrana s ~výkonem (power_est_w z hp_nominal_kw) a režimem, v klidu teplota aku; spotřebiče omezeny na 2 (TČ zabral slot). Samokalibrace hp_nominal_kw a billing řádek TČ přesunuty do další verze (potřebují pár dní dat z hp_runs).

## v0.64.3 — HOTFIX: adaptér stiebel_isg neměl connect()/close() → collector.reconcile ho nikdy nepřipojil („Připojení modulu selhalo, zkusím příště" každý cyklus) → žádné vzorky → červený puntík v Modulech, žádná karta TČ, žádná data. Doplněn lifecycle dle rozhraní solis/uvr_cmi (connect = otevření Modbus TCP přes to_thread, close = zavření klienta); otestováno: connect nevisí, read na mrtvém hostu vrací prázdný Reading (ne crash), build_adapter s heat_pump typem + device_id→unit remap OK. Poučení do standardu: nový adaptér vždy ověřit proti reconcile rozhraní (connect/close/read coroutiny).

## v0.64.2 — TČ: hp_runs (historie spínání) + denní agregace + kWh/COP na kartě. Bit6 kompresoru OVĚŘEN za běhu (0x0051). Edge detektor v collectoru (heatpump/service.on_snapshot): False→True otevírá běh (mode, T_venk), True→False zavírá; energie běhu se AKUMULUJE po vzorcích Σ max(0, Δ*_today) — robustní vůči půlnočnímu resetu čítačů (totals mrtvé); průběžné acc_* v DB → restart kolektoru uprostřed běhu adoptuje otevřený běh, osiřelý běh se uzavře posledním ts. Plně otestováno (náběh/doběh, reset, adopce, osiřelec). Denní agregace hp_db.daily: pražské dny, el/heat = max(*_today) za den (topení+TUV zvlášť), COP jen při el>0, runtime_min + n_starts z hp_runs. API: /heat-pump/daily?days=N, /heat-pump/runs?limit=N. Karta 🌀 rozšířena: „měsíc ⚡ X kWh · dnes běh 3h05m · 4× start · poslední 06:12" (refresh agregací 2 min). Číslování posunuto hotfixem: tento krok = §10 bod 2.

## v0.64.1 — HOTFIX v0.64.0: API padalo při startu (login „přihlášení selhalo"). Příčina: ems/heatpump/routes.py importoval neexistující ems.api.auth — správně je ems.auth.deps.require_permission("read") (vzor planner_routes). ImportError shodil celý api kontejner → nginx 502 na /api/auth/login. Oprava + nový standard kontroly: kromě py_compile vždy plný import smoke `import ems.api.main` + `import ems.collector.main` (py_compile ImportError neodhalí). Poznámka: hp_runs/hp_daily se přesouvají do v0.64.2.

## v0.64.0 — Tepelné čerpadlo Stiebel Eltron (ISG): adaptér + typ heat_pump + telemetrie + karta. Mapa registrů OVĚŘENA sweepem na kuse (docs/STIEBEL-ISG-BRIEF.md §OVĚŘENO): WPM3 (ne 3i), energetické páry doc-3501/3511 jsou na kuse TOPENÍ (prohozené vs. dokumentace, ověřeno proti displeji „VD TOPENÍ DEN"), *_total čítače mrtvé (0) → denní agregace pojedou z *_today, runtime registry neexistují → jen hp_runs (v0.64.1), TUV/NHZ není. Nový adaptér stiebel_isg (pymodbus, addr = doc−1, sentinel 0x8000→None, blokové čtení 507–519/2501–2507/3501–3516/1501/5001, poll 30 s, jen čtení, výpadek ISG → prázdný Reading, ne crash). Nový DeviceType.HEAT_PUMP + HP_* metriky v samples (t_outdoor/t_tank/t_buffer(+set)/pressure/compressor/fault/power_est/el+heat today). Hypertable hp_telemetry (plný snapshot 30 s vč. status bitů a totals), zápis v poll_device. API GET /api/localities/{id}/heat-pump/state. UI: adaptér „Stiebel Eltron ISG (TČ)" v Modulech (host/port/device_id/hp_nominal_kw/nhz_kw, typ heat_pump), karta 🌀 Tepelné čerpadlo ve stat gridu lokality (režim s točící ikonou při běhu, aku/buffer/venku, dnes el+teplo kWh + COP, ⚠ fault, 🔒 EVU). Config pilotu: host 192.168.6.174, port 502, device_id 1, hp_nominal_kw 3.5, nhz_kw 0. PENDING: ověřit bit6 kompresoru za běhu (mini-check ráno).

## v0.63.1 — Spínané spotřebiče: vlastní spouštěče (přebytek/spot, SoC hystereze, hlídač sítě) označeny jako ZASTARALÉ a schovány. Formulář = jen definice (název, cíl, zařízení) + tlačítka; celý aparát spouštěčů sbalen do <details> „⚠️ Zastaralý vlastní spouštěč (nepoužívat)". Nové spotřebiče se zakládají s VYPNUTOU starou automatikou (enabled=false) — spouštění řeší 🧠 plánovač (model spirály) a ⏰ Časový plán. Tabulka: sloupce Spouštěč+Aktivní sloučeny do „Stará automatika" — u vypnuté „—", u stále zapnuté výstražný badge „⚠ {typ}" s doporučením vypnout (nic se nevypíná automaticky, backend beze změny). Ruční spínání, test a stav zůstávají.

## v0.63.0 — ⚡ Energetický tok lokality: živý animovaný diagram. U názvu lokality na dashboardu tlačítko „⚡ tok" → modal se SVG schématem domu: ☀️ FVE (aktuální kW + plán dnes), 🗼 Distribuce (odběr/dodávka), 🏠 Dům (příkon + dnešní spotřeba), 🔋 Baterie (SoC % + proužek nabití + nabíjí/vybíjí kW), 🔌/♨️ definované spotřebiče lokality (zapnuto/vypnuto, u spirály příkon z modelu plánovače). Toky mezi prvky = ANIMOVANÉ čárkované šipky (CSS dashoffset), tloušťka ≈ výkon, směr dle znaménka (síť import modře / export zeleně, baterie nabíjení/vybíjení fialově, spotřebiče oranžově), neaktivní tok šedě tečkovaně. Nahoře chip „🧠 Plánovač řídí: {akce} · ♨️ spirála ON — {důvod}" (jen když je chytré řízení zapnuté). Auto-refresh 5 s, klik mimo/✕ zavře. Čistě frontend (data: aggregate-now vč. battery_w, /api/planner, /api/outputs filtrované na lokalitu).

## v0.62.8 — Vyjasnění rolí spotřebičů na stránce Řízení (reakce na dotaz „proč je Ohřev vody 4×"). Sekce „⏱️ Časovaný spotřebič" přejmenována na „♨️ Spirála — model pro plánovač" + nový popis: NEplánuje časy, ale dává plánovači fyzikální model spotřebiče (příkon do bilance, strop nádrže dle živé teploty, denní strop, ochrana relé min běh/klid) — přes něj běží ekonomický soak, anti-ořez a „spirála poslední". Doplněno upozornění na souběh: pravidlo ⏰ Časového plánu na stejný výstup má v okně přednost, ale nehlídá T_max ani min běh/klid. Popsán i stav „— žádný —" (plánovač spotřebič neřídí). Role sekcí: 🔌 = definice výstupů + ruční spínání, ⏰ = vynucené časy s podmínkami, ♨️ = model pro chytré řízení, 🧭 panel = jen čtení.

## v0.62.7 — Úklid stránky Řízení (duplicity + mrtvé sekce). (1) ODSTRANĚNA sekce „📈 Spotová automatika (zastaralé)" — dávno nahrazena chytrým řízením; backend pravidel zůstává (existující pravidla dál vidí panel „Co ovlivňuje tuto lokalitu"). (2) „⚙️ Pokročilé" zbaveno 9 duplikátů, které jsou v žebříčku (kapacita, SoC min, rezerva výpadku, max nabíjení, strop exportu, export floor, hodnota tepla, TČ TUV) — zůstává jen zbytek (max vybíjení, horizont, sezóna+prahy, TČ vytápění, jistič, nádrž kWh/°C) + odkaz na žebříček. (3) „Neplánovat odběr nad" bylo 2× v žebříčku — ponecháno jen v řádku 🔌 Levné nabíjení. (4) „🔌 Spínané spotřebiče": podtitul nově doporučuje automatiku řešit přes ⏰ Časový plán s podmínkami (audit, víc možností); definice výstupů a ruční spínání beze změny. Chytré řízení (engine) záměrně ZŮSTÁVÁ — časový plán je přebíjení, ale noční rezervu, ekonomiku prodeje, anti-ořez a soak počítá průběžně planner.

## v0.62.6 — Podmínka počasí: práh pro DNES nebo ZÍTRA. Nový select „Práh pro den" (dnes default / zítra) u podmínky ☀️/☁️ — typické užití: večerní pravidlo „nech baterii nabitou / nabij ze sítě, když má být zítra škaredě" (☁️ < 40 kWh zítra). Zítřek se bere ze STEJNÉ predikce jako karta „zítra" na dashboardu (pv_forecast_days_kwh, jen kompletní den); bez dat pro zítřek se podmíněné pravidlo konzervativně nespustí (audit ukáže „predikce zítra ?"). Sloupec cond_sun_day (ALTER IF NOT EXISTS), validace today|tomorrow, badge „☀️ ≥80 kWh zítra", vzorec v auditu „☀️ predikce zítra 25.0 < 40 kWh → ANO".

## v0.62.5 — Audit: povel planneru nese i důvod, PROČ zrovna neřídí časový plán. Když je okno bateriového pravidla časově aktivní, ale podmínky ho blokují (typicky po v0.62.4: predikce pod prahem), planner při převzetí přibalí params.schedule_blocked = [{rule_id, label, window, formula}] — tedy např. stop/self-use nově ukáže „Ranní vybíjení 06:00–12:00: ☀️ predikce 75.0 ≥ 80 kWh → NE … ⇒ NESPOUŠTĚT". Povel ze schedule má dál plné params.conditions (v0.62.4). Kombinace = z auditu je vždy čitelné, kdo řídí a proč.

## v0.62.4 — Časový plán: PODROBNÝ AUDIT PODMÍNEK + jednotný zdroj predikce (reakce na reálný incident: pravidlo „☀️ ≥80" se ráno spustilo, ač karta ukazovala plán 75 kWh). (1) Příčina nekonzistence: podmínka se vyhodnocovala z ŽIVÉ predikce v čase běhu, zatímco karta „Plán dnes" ukazuje ranní snapshot — předpověď se mezi půlnocí a ránem přepočítává, takže pravidlo mohlo projít na čísle, které uživatel nikdy neviděl. Oprava: podmínka počasí nově čte TOTÉŽ číslo jako dashboard (pv_forecast_days_kwh → snapshot dne, fallback živý součet) — žádný rozpor UI vs. rozhodnutí, prah je stabilní celý den. (2) Audit: rule_conditions_explain() vrací vstupy, prahy, latche, logiku a lidský vzorec („☀️ predikce 75.0 ≥ 80 kWh → NE A ZÁROVEŇ 🔋 SoC 60.0 ≥ 25 % (latch: vstup OK) → ANO … ⇒ NESPOUŠTĚT"). U povelů baterie ze schedule jde do command_audit params.conditions {formula, logic, inputs{value/threshold/ok/latched}, rule_id, window}; u spínaných výstupů se vzorec přidává do reason. Blokovaná pravidla s podmínkami se logují (debug log collectoru). rule_conditions_ok deleguje na explain (jediný zdroj pravdy, plné testy vč. chybějících dat „?").

## v0.62.3 — Graf Souhrn lokality: SoC baterie na PRAVÉ ose Y (%). Nová série „SoC baterie" — fialová ČÁRKOVANÁ (stejná rodina jako výkon baterie, konzistentní s predikčním grafem), vlastní pevná škála 0–100 % s popisky vpravo (0/25/50/75/100 + otočený titulek „SoC %"); levá kW osa se dál škáluje jen podle výkonových sérií. MultiChart obecně podporuje série s axis:"pct" (čárkovaně, tooltip v %, kroužek hoveru na správné ose, legenda klik = skrytí funguje i pro SoC). Backend: aggregate_history metriky *_soc/*_pct přes zařízení PRŮMĚRUJE místo sčítání (součet SoC dvou baterií je nesmysl). Popisek baterie rozšířen na „Baterie (+ nabíjení)" — v legendě i pohyblivém tooltipu (jeden zdroj labelu) — aby bylo jasné, že kladné hodnoty = nabíjení, záporné = vybíjení.

## v0.62.2 — Design: (1) Klik na „TERA EMS" v topbaru vede vždy na dashboard (brand je NavLink na /). (2) Souhrn lokality přestavěn z dlouhého textového řádku na kartičkovou mřížku (Stat komponenta: ikona + popisek / velká hodnota / podřádek): 🏠 Spotřeba (kW teď / dnes kWh), ☀️ FVE (kW / dnes kWh), 🔮 Plán FVE dnes + podřádek „zítra X · pozítří Y", 🔋 Baterie %, 🗼 Ze sítě (kW / dnes kWh · Kč), ↗️ Do sítě (kW / dnes kWh · Kč), vpravo legenda „kW = teď · kWh/Kč = dnes {datum} / aktualizováno {čas}"; tooltipy na kartách. (3) Predikce na 3 dny: nový planner_service.pv_forecast_days_kwh — dnešek preferuje ranní snapshot pv_forecast_daily, zítřek/pozítří živé součty predikce jen jsou-li kompletní (≥ 20 hodinových bodů, neúplný den by mátl); aggregate-now vrací pv_forecast_days (+ pv_forecast_kwh pro zpětnou kompat). LocalityNow přesunut z <h2> pod nadpis (validní HTML, klik na název dál sbaluje).

## v0.62.1 — Denní detail účtování: doplněna SPOTŘEBA po dnech. Stejná logika jako měsíční řádek (konzistence): přímé load_power, a když chybí/je nula, bilance FVE + import − export − Δbaterie (battery_power net), vše po pražských dnech. billing_db.hourly_pv zobecněno na hourly_metric_kwh(metric) (pv_power/load_power/battery_power, pv_forecast se nemění). Denní řádek tedy nově: Výroba (☀️ predikce) | Spotřeba | Do sítě | Ze sítě | Kč | Saldo.

## v0.62.0 — Zúčtovací období: v denním detailu predikce vs. skutečná výroba FVE (od nasazení dál). Nová tabulka pv_forecast_daily — collector 1× denně (první tik dne, pražský čas) uloží snapshot predikce celého dne (ON CONFLICT DO NOTHING = ranní predikce vyhrává); zpětně data nejsou (predikce se historicky neverzovala), takže sloupec se plní „od teď". Denní řádky rozkliku měsíce: sloupec Výroba = skutečná denní výroba FVE (hourly_pv, pražské dny) + šedě „(☀️ X)" = tehdejší predikce → přímé denní srovnání predikce/realita, ideální pro kalibraci prahů slunečna i důvěry v plánování. Endpoint /billing/days vrací pv_kwh + pv_forecast_kwh. UI Řízení: očíslované plány zarovnány VLEVO (hlavička i datový řádek, data odsazená pod popis).

## v0.61.7 — Dashboard: v souhrnném řádku lokality nově „☀️ plán X kWh/den" = predikovaná dnešní výroba FVE (today_pv_forecast_kwh — součet predikce pro pražský den, stejný podklad jako podmínka počasí v časovém plánu). Endpoint aggregate-now vrací pv_forecast_kwh (jen s locality id; bez predikce se pole vynechá a UI nic neukáže). Zobrazeno hned za aktuální FVE (kW / kWh dne), takže vidíš vedle sebe: kolik už se vyrobilo vs. kolik se dnes celkem čeká.

## v0.61.6 — UI: pravidlo časového plánu ve dvou řádcích. Řádek 1 = číslo (kroužek) + POPIS (label; bez popisku název akce) + checkbox/✎/✕. Řádek 2 = data plánu: čas od–do, dny, akce (+kW / spotřebič), podmínkové badge. Čistě frontend.

## v0.61.5 — UI: pravidla časového plánu očíslovaná kroužkem dle pořadí startu (řazení už bylo ORDER BY time_from, id — dřívější začátek = nižší číslo, při shodném začátku dřívější zadání = nižší číslo). Čistě frontend (badge s tooltipem).

## v0.61.4 — Podmínka 🔋 baterie: zatržítko „hlídat SoC po celou dobu" (stejně jako u spotu). Default zaškrtnuto = průběžné hlídání (dosavadní chování — SoC funguje i jako stop-podlaha). Odškrtnuto = SoC se ověří JEN NA VSTUPU okna a pravidlo dojede celé okno bez ohledu na další vývoj (badge „🔋 ≥60 % (jen vstup)"). Vlastní latch sloupec latched_soc_window (nezávislý na spotovém latched_window — oba režimy lze kombinovat v jednom pravidle), persistentní v DB, klíč s datem startu okna (přes půlnoc OK). soc_cond_ok() vytažen jako čistá funkce, set_rule_latch(field) s whitelistem. Sloupce cond_soc_hold/latched_soc_window (ALTER IF NOT EXISTS).

## v0.61.3 — UI: pravidla časového plánu jako mini zaoblené boxy (stejný vizuál jako velké boxy žebříčku — rámeček, radius 8, odsazení mezi řádky). Editované pravidlo má oranžový rámeček, vypnuté je ztlumené (opacity). Čistě frontend.

## v0.61.2 — Podmínky časového plánu: volitelné spojení AND / OR. Dosud se víc podmínek (☀️/🔋/💰) spojovalo vždy jako AND (všechny musí platit). Nově per pravidlo „Spojení podmínek": „všechny (A ZÁROVEŇ)" = dosavadní chování (default, zpětně kompatibilní — starší pravidla bez cond_logic jedou AND), nebo „stačí jedna (NEBO)". Select se ve formuláři ukáže, až když jsou aktivní ≥ 2 podmínky. Vyhodnocení: každá DEFINOVANÁ podmínka → bool (chybějící podklad = nesplněná: v AND blokuje celé pravidlo, v OR mohou zabrat ostatní), pak all()/any(); spot latch („jen vstup") se v obou režimech počítá jako splněný spot. Badge v seznamu odděluje „ · " (AND) vs „ NEBO " (OR). Sloupec cond_logic (ALTER IF NOT EXISTS), validace and|or.

## v0.61.1 — Spotová podmínka časového plánu: zatržítko „hlídat cenu po celou dobu". Zaškrtnuto (default) = průběžné hlídání jako dosud (cena uteče → pravidlo se během okna vypne). Odškrtnuto = cena se ověří JEN NA VSTUPU okna a pravidlo pak dojede celé okno bez ohledu na další vývoj ceny. Implementace latch: sloupec cond_spot_hold (settable) + interní latched_window ('YYYY-MM-DD|HH:MM' = identita běhu okna, u oken přes půlnoc patří ranní část včerejšímu startu) — persistováno v DB, přežije restart collectoru; klíč obsahuje datum, takže starý latch další den automaticky neplatí. Ostatní podmínky (☀️, 🔋) zůstávají vždy průběžné. Badge v seznamu: „💰 spot ≥ 4 Kč (jen vstup)".

## v0.61.0 — Časový plán: podmínka 💰 SPOT (vedle ☀️ počasí a 🔋 SoC). Pravidlo lze omezit na „spot ≥ X" / „spot ≤ X" Kč/kWh — vyhodnocuje se PRŮBĚŽNĚ (aktuální OTE cena z market_state, CZK/MWh → /1000). ZÁPORNÉ ceny plně podporované: prah může být např. -0.1 (typicky „⚡ Nabíjet jen když spot ≤ -0.1") a prah 0 je platná hodnota (žádný default fallback — explicitní None-check místo `or`). Kombinovatelné s ostatními podmínkami (musí platit všechny); bez dat (market_state prázdný) se podmíněné pravidlo nespustí. Sloupce cond_spot_op/cond_spot_czk (ALTER IF NOT EXISTS), validace API, badge v seznamu (💰 spot ≤ -0.1 Kč), UI select + pole Kč/kWh s hintem na záporné hodnoty; frontend parsuje Number.isFinite (0 a záporné se neztratí).

## v0.60.0 — Časový plán: EDITACE pravidel + volitelné PODMÍNKY. (1) Editace: tlačítko ✎ u pravidla načte hodnoty do formuláře (řádek se zvýrazní), „💾 Uložit změnu" / „Zrušit"; enable/disable checkbox a ✕ zůstávají. (2) Podmínky (volitelné, bez podmínky = jako dřív): ☀️/☁️ počasí — pravidlo se spustí jen když predikce DNEŠNÍ výroby ≥ / < prah kWh/den (helper today_pv_forecast_kwh, pražský den, per-pravidlo prah, default 30); 🔋 baterie — jen když AKTUÁLNÍ SoC ≥ / ≤ zadané % (vyhodnocuje se PRŮBĚŽNĚ každý tik, ne jen na začátku okna — když SoC klesne pod práh během vybíjení, pravidlo se deaktivuje a plánovač převezme; funguje tedy i jako stop-podlaha nezávislá na průběhu). Kombinace obou podmínek = musí platit obě. Chybí-li podklad (predikce/SoC), podmíněné pravidlo se konzervativně NEspustí. Nové sloupce cond_sun/cond_sun_kwh/cond_soc_op/cond_soc_pct (ALTER IF NOT EXISTS), validace v API, čistá rule_conditions_ok() s testy. Pravidla v seznamu ukazují podmínkové badge (☀️ ≥30 kWh · 🔋 ≥80 %).

## v0.59.1 — FIX: endpointy časového plánu měly zdvojený prefix (/api/planner/api/planner/{id}/time-rules) — router má prefix="/api/planner" a nové dekorátory omylem uváděly plnou cestu → UI dostávalo 404 Not Found na správné adrese. Opraveno na relativní cesty (/{locality_id}/time-rules[...]). Nezapomenout: po deploji vždy `up -d --force-recreate` — běžící uvicorn si vyměněné soubory sám nenačte (docker exec ukáže novou verzi, server servíruje starou).

## v0.59.0 — ⏰ Časový plán jako priorita 2 v „Jak to chytře řídíme". Nová tabulka planner_time_rules + CRUD /api/planner/{id}/time-rules: pravidla s oknem HH:MM–HH:MM (pražský čas, podpora přes půlnoc), dny v týdnu (ISO 1–7), akce force_discharge (vybíjení přebytků do sítě jako ruční „Vybíjet teď") / force_charge / stop baterie / output_on / output_off (jakýkoliv eWeLink/relé výstup), výkon kW, popisek, enable/disable. Exekuce v tick_planner: aktivní pravidlo PŘEBÍJÍ plánovač — baterie: desired/cmd z pravidla (source=schedule, audit „schedule"), po konci okna planner plynule přebírá; výstupy: force_output dle pravidla, spirála se v okně svého výstupu časovému plánu podřizuje (žádné přetahování). Ruční zásah (30 min) zůstává nad časovým plánem; bezpečnostní podlaha nad vším (force jede na limitech měniče). UI: v žebříčku pevný box „2. ⏰ Časový plán 🔒" (čárkovaný rámeček, vycentrovaný) — seznam pravidel (checkbox zap/vyp, od–do, dny, akce, výkon/spotřebič, ✕) + formulář (akce, spotřebič z výstupů, výkon, od/do time picker, dny Po–Ne toggle, popisek). Draggable řádky přečíslovány 3–7.

## v0.58.2 — Zúčtovací období: rozklik měsíce na DENNÍ detail. Nový endpoint GET /api/localities/{id}/billing/days?month=YYYY-MM — denní rozpad kWh a Kč ze sítě / do sítě, počítaný z hodinových dat (hourly_grid_spot) přes pricing_cost.price_czk_kwh se SAZEBNÍKEM PLATNÝM V TEN DEN (pricing_db.get_effective(loc, at=den) — rate card valid_from → historicky reprodukovatelné ceny dle tehdejšího spotu). Dny se seskupují podle pražského času (UTC hodina 30.6. 23:00 patří do 1.7.). Legacy pevný tarif respektován. UI: v tabulce Zúčtovací období je měsíční řádek klikací (▸/▾) — rozbalí denní řádky (datum se dnem v týdnu, do sítě/ze sítě kWh, Kč, saldo, barevně), lazy-load s cache per měsíc.

## v0.58.1 — Spirála skutečně POSLEDNÍ v merit order (reálný případ z pilotu: FVE 17,2 kW, dům 6,9, spirála 6, do sítě jen 4,3 při plné baterii — spirála žrala 6 kW kvůli ~1 kW ořezu, 5 kW ušlého prodeje). (1) Reaktivní anti-ořez už nedrží spirálu přes virtuální export ≥ strop, ale sepne až když by se jinak OŘEZAL podstatný podíl jejího příkonu: (virtuální export − strop) ≥ příkon × spiral_curtail_frac (nový knob, default 0.6 → u 6 kW spirály až od ~3,6 kW ořezu). (2) Plánový soak: když je spirála v žebříčku POD baterií i prodejem (default), platí režim „jen z ořezu" — v přebytkových hodinách běží pouze pokud (přebytek − nabíjení baterie − strop exportu) ≥ příkon × frac; dům → síť → baterie mají přednost. Deficitní soak (noc, cena ≤ hodnota tepla, záporné ceny, HOLD baterie) beze změny. Přetažením spirály výš v žebříčku se vrací ekonomický/surplus-first režim. Knob „Ořez od podílu (0–1)" v řádku ♨️ Spirála.

## v0.58.0 — Priorita „Prodej před nabíjením baterie" (export-first za slunného dne). Do žebříčku „🧭 Jak to chytře řídíme" přibyla položka 🔋 Nabíjení baterie z FVE. Když je 🔻 Prodej přetažen NAD ni, planner v přebytkových hodinách prodává hned (pořadí: dům → síť → baterie → spirála) — ale JEN pokud (a) zbývající denní přebytek dle predikce baterii stejně naplní (konzervativně ×0.75) a (b) cena prodeje je nad podlahou. Jak den ubíhá a budoucího slunce ubývá, plán sám přepne na nabíjení (charge_pv), takže baterie je před večerem plná. core.plan: nový param export_before_battery + větev exp_first (reason „prodej před nabíjením (slunce ještě dodá ~X kWh)"). Zpětná kompatibilita: 'battery' chybějící ve starším uloženém priority_order se vkládá PŘED export (backend _priorities i UI parser shodně) → původní chování (baterie první) se bez zásahu nemění.

## v0.57.1 — Dashboard: sbalitelné lokality + legenda „teď / dnes" + čas aktualizace. (1) Lokality se už nevybírají přepínačem — všechny jsou pod sebou a každá se dá kliknutím na název sbalit/rozbalit (▸/▾). Sbalená lokalita ukazuje jen řádek se souhrnem (LocalityNow) a její obsah (grafy, panely, účtování) se vůbec nenačítá — šetří to i dotazy. Stav sbalení se pamatuje (localStorage ems.dash.open); default: jediná lokalita rozbalená, u více lokalit rozbalená dřív vybraná. (2) Souhrnný řádek lokality nově končí legendou: „— kW = teď · kWh/Kč = dnes 5. 8. 2026 · aktualizováno 14:32:05" (+ title tooltip), takže je jasné, že první číslo (kW) je okamžitý výkon a hodnoty za lomítkem jsou denní součty; čas se obnovuje s každým 30s refreshem.

## v0.57.0 — Noční rezerva jako priorita + cenový strop importu + UI „🧭 Jak to chytře řídíme". Reakce na reálný problém: baterie se do půlnoci vybila a v noci se bralo z gridu za drahé ceny. (1) Nový knob import_price_ceiling_czk (1.0): nad tuto cenu nákupu se NIKDY neplánuje odběr z gridu (charge_grid jen v hodinách pod stropem; noční levné 2–5 h zůstává OK). (2) reserve_margin_pct (20 %): bezpečnostní marže noční rezervy proti podstřelené predikci spotřeby (reálný odběr > predikce → rezerva došla dřív). (3) priority_order (JSON, drag&drop v UI): pořadí rezerva/export/spirála/nabíjení. Reálné dopady pořadí: rezerva nad exportem (default) = večerní špička rezervu neprodá; export přetažen výš = drží se jen bezpečnostní podlaha (víc prodeje, riziko importu). Spirála nad exportem = žere přebytek před prodejem bez ohledu na cenu (surplus_always v schedule_soak). Bezpečnostní podlaha (soc_min+výpadek) je vždy nad vším, nejde přetáhnout. (4) UI: nová sekce „🧭 Jak to chytře řídíme" v kartě Chytré řízení — vycentrovaný žebříček 1–5 (🛡️ podlaha 🔒, 🌙 rezerva, 🔻 prodej, ♨️ spirála, 🔌 levné nabíjení), drag&drop řádků 2–5, klik rozbalí příslušné knoby k editaci, dole textové vazby (predikce→rezerva, I5→strop spirály, sezóna→hodnota tepla, plná baterie+přetok→anti-ořez, ruční zásah→30 min).

## v0.56.1 — VÝKON: seznam zařízení přestal full-scanovat hypertable samples. list_devices (api/db.py) dělal GROUP BY + max(time) přes celou samples (8,6M řádků) každých ~30 s → ~1,9 s/dotaz, ~95 % času DB (pg_stat_statements). Přepis: driving set = modules UNION aktivní device_id za posledních 5 min, last_seen per zařízení přes LEFT JOIN LATERAL (ORDER BY time DESC LIMIT 1) → index lookup po idx_samples_dev_time. Sémantika zachována (WHERE aktivní OR má lokalitu). Stejný vzor i v modules/db.py list_all_with_status (GROUP BY přes samples → LATERAL). Nový index idx_samples_dev_time (device_id, time DESC) přidán do infra/timescaledb/init.sql pro čisté instalace — NA PROVOZU JE NUTNÉ HO ZALOŽIT RUČNĚ (viz deploy pokyny). Očekávání: jednotky ms místo 1,9 s.

## v0.56.0 — OPRAVA ÚČTOVÁNÍ: koruny se počítaly z HOLÉHO SPOTU, ne ze sazebníku lokality. billing/db.py násobilo hodinovou energii přímo spot cenou (avg(price)/1000) a ignorovalo `locality_tariff` — tedy přirážku k nákupu, distribuci VT/NT, poplatky i provizi z prodeje. Plánovač přitom používal správný model (pricing/cost.price_czk_kwh) → dva různé cenové modely v jednom systému. Důsledek: „Cena ze sítě" podhodnocená (chyběla přirážka+distribuce+poplatky), „Cena do sítě" nadhodnocená (neodečtená provize). Oprava: nové `monthly_cost(device_ids, tariff, start, end)` + `hourly_grid_spot()` počítají cenu per hodinu přes tentýž `pricing_cost.price_czk_kwh` jako plánovač (JEDEN zdroj pravdy, respektuje VT/NT). Stejně opraveno `today_spot_cost(device_ids, tariff)` (dnešní Kč v souhrnu dashboardu) a `spot_cost_total`. Legacy pevný tarif (locality.pricing_mode='tariff') zůstává jako override. NOVĚ v tabulce Zúčtovací období: sloupec **Saldo** (do sítě − ze sítě, per měsíc i celkem), paušály za období (fees_czk, mimo saldo — účetní položka, do dispečinku nevstupuje) a vysvětlivka co v ceně je + upozornění, že měření je z měniče, kdežto faktura z fakturačního elektroměru.

## v0.55.0 — Dispatch v2, vrstva 2c-2: reaktivní anti-ořez trigger (brief §4). Kromě prediktivního soaku teď spirála soakuje i REAKTIVNĚ mimo plán: když je baterie ~plná (SoC ≥ 98 %) a přetok do sítě je na stropu měniče (grid_export_limit_kw) a nádrž pod T_max → sepne, ať se energie neořeže. Klíč: VIRTUÁLNÍ export = měřený přetok + (běží-li spirála) její příkon → po sepnutí se podmínka sama nezruší (soak drží, dokud je co ořezávat). planner_service.anti_curtailment() čte živé SoC (battery_soc), přetok (grid_power, záporné=export) a teplotu nádrže (tank_s_bot); tick_planner override pouští jen když plán říká OFF, pod anti-short-cycle (min běh/klid). Knob spiral_anti_curtail (default ON) + přepínač v kartě Chytré řízení („⚡ soak přetoku"). Zbývá už jen list minery/wallbox + UI „Časované spotřebiče" jako datový model (nízká priorita, HW zatím není).

## v0.54.1 — FIX (UI + logika): (1) Pole ve „Časovaném spotřebiči"/Pokročilém ztrácela fokus po každém znaku — pomocná komponenta F byla definovaná uvnitř renderu (nová identita každý render → React remountoval input). Přesunuta na úroveň modulu (cfg/set jako props) → kurzor drží. (2) Noční rezerva nedržela bezpečnostní podlahu: počítala se jako spotřeba_noci + výpadek (chyběl soc_min) a noční/ranní podlaha klesala až na soc_min → baterie přes noc projídala i výpadkovou rezervu a ráno (2–5 h) dobírala ze sítě i za jasného počasí. Oprava: night_reserve = spotřeba_noci + (soc_min+výpadek); adaptivní ranní SoC i noční podlaha teď mají dno na soc_min+výpadek, ne soc_min. Baterie tak přes noc nesjede pod výpadkovou rezervu. Ladění: kdo chce ráno pouštět baterku níž (a dobírat levnou noční z gridu jako arbitráž), sníží „Rezerva výpadek %"; kdo nechce večerní prodej, vypne „vybíjet do sítě".

## v0.54.0 — Dávka B: UI karta „🧠 Chytré řízení" (místo curl konfigurace). Přestavěn PlannerPanel v Řízení: hlavní přepínače (zapnuto / vybíjet do sítě), živý souhrn plánu (sezóna, noční rezerva %, ranní SoC %, spirála kWh/den, TČ noc, hodnota tepla — z /refresh), sekce „⏱️ Časovaný spotřebič" (výběr výstupu + příkon + denní strop + T_max + min běh/klid), sbalené „⚙️ Pokročilé" (kapacita, SoC, rezervy, limity, export floor/strop, hodnota tepla, sezónní prahy, TČ TUV/vytápění, jistič, nádrž kWh/°C). Ukládá všechny knoby (string/bool/číslo správně). Stará „📈 Spotová automatika" schována do sbaleného <details> „(zastaralé — nahrazeno chytrým řízením)". Balení tarballu nově vylučuje i infra/Caddyfile (odpadá restart Caddy po deploji).

## v0.53.1 — FIX: spirála flapovala (ON v :00, OFF v :05, každou hodinu) — ekonomický soak při 30min přeplánování přeřazoval „nejlevnější hodiny do stropu" a aktuální hodina vypadávala z výběru → relé cvakalo, 5 min topení/hod. Doplněn anti-short-cycle do force_output: min_on_s (nevypne dřív než po min. době běhu) + min_off_s (nezapne dřív než po min. klidu); čte on_since/last_action_at výstupu. Knoby spiral_min_on_min (30), spiral_min_off_min (15). tick_planner je předává. Winddown (vypnutí Smart Control) min-on obchází (default 0). Spirála teď běží v souvislých blocích, ne v 5min pulzech.

## v0.53.0 — Predikce/dispatch v2, vrstva 2c-1: ekonomický soak časovaných spotřebičů (brief §4,§7). Spirála už NEhoní fixní denní target k deadlinu — běží ekonomicky: nový `ems/planner/deferrable.py` (čistá funkce, generický merit-order pro list zátěží, spirála = n=1) pustí spotřebič v hodině, kde se jeho teplo/výnos vyplatí VÍC než marginální cena energie (přebytek→cena prodeje, deficit→cena nákupu), seřazeno od nejlevnější hodiny, do vyčerpání STROPU NÁDRŽE (z živé teploty I5: (T_max−I5)·kWh/°C) a v rámci jističe. value_per_kwh spirály = hodnota_tepla[sezóna] (léto konfig, zima≈0 → jen záporný spot). Baterie HOLD při nočním grid soaku (spotřeba jde do importu, baterie se nevybíjí pod noční rezervu). run_locality čte živou I5 (tank_s_bot), počítá heat budget, plánuje soak a do plánu zapisuje deferrable_on + upravený import/export; vrací spiral_soak_kwh. Knoby: spiral_tmax_metric (tank_s_bot), spiral_tmax_c (65), spiral_kwh_per_deg (2.33); spiral_target_kwh teď slouží jako volitelný denní strop / fallback bez čidla. VRSTVA 2c-2 (list minery/wallbox + UI karta „Časované spotřebiče" + reaktivní anti-ořez trigger) následuje.

## v0.52.0 — Predikce/dispatch v2, vrstva 2b: noční rezerva + adaptivní ranní SOC + model TČ (brief §1,§2,§6). Nový `ems/planner/reserve.py` (čisté funkce): night_indices (nejbližší noční okno z dolní hrany FVE), night_reserve_kwh = Σ(dům+TČ−FVE_lo)⁺ přes noc + výpadková rezerva, tomorrow_surplus_kwh (zítřejší dobití z dolní hrany), adaptive_morning_soc_kwh (jasno zítra→soc_min, zataženo→drž víc), floor_profile_kwh (před nocí=noční rezerva, noc=ranní cíl, po=soc_min). thermal.hp_load_profile = dvousložkový model TČ: TUV celoroční baseline (tc_tuv_kwh_den/24, jede i v létě) + vytápění hp_power_kw(T_venk). core.plan přijímá per-hodinový floor_kwh (nahrazuje skalární floor) → večerní špička NEPRODÁ energii na překlenutí noci, baterie v noci sjede na adaptivní ranní cíl. run_locality čte venkovní teplotu (fdb.latest_weather, Open-Meteo temp_c), staví profil TČ, počítá rezervu i ranní SOC a vrací night_reserve_kwh/pct, morning_soc_pct, hp_night_kwh, tomorrow_pv_surplus_kwh. Knob tc_tuv_kwh_den (4 kWh/den seed). VRSTVA 2c (deferrable list + spirála 2 triggery + merit order) následuje.

## v0.51.0 — Predikce/dispatch v2, vrstva 2a: ekonomika exportu + sezónní/tepelný základ (brief §5,§7,§8,§11). Nový `ems/planner/thermal.py` (čisté funkce, SEED hodnoty): cop(T_venk) clamp, hp_power_kw(T_venk) model TČ, heat_value_czk_kwh(sezóna) (léto=konfig, zima≈0), detect_season/resolve_season (7denní průměr FVE + hystereze prah_zima/leto, ruční override auto|summer|winter). core.plan rozšířen (zpětně kompatibilní): (1) export floor — pod export_price_floor_czk (0.7) NIKDY nevybíjet do sítě; (2) strop měniče grid_export_limit_kw (9.25) na export kWh/h (PV i baterie); (3) záporná cena importu → aktivně táhni z gridu (charge_grid). run_locality počítá sezónu z 7denního průměru FVE a vrací season/heat_value_czk/pv_7d_avg_kwh. planner_config + knoby §11: grid/dso_export_limit_kw, export_price_floor_czk, hodnota_tepla_leto, season_mode, prah_zima/leto, tc_prikon_kw, tc_cop_a/b/min/max. VRSTVA 2b (noční rezerva + adaptivní ranní SOC + TČ do rezervy) a 2c (deferrable list + spirála 2 triggery + merit order) následují.

## v0.50.2 — FIX: UvrCmiAdapter nemělo metodu connect() → collector ji volá u každého modulu (Solis/Goodwe ji mají kvůli navázání spojení) → „object has no attribute 'connect'" a modul se nikdy nerozjel. Doplněn prázdný async connect() (CMI je bezstavové HTTP, žádné trvalé spojení). CMI z hosta ověřeno funkční (teploty tečou), takže po nasazení data poteče.

## v0.50.1 — UI: adaptér `uvr_cmi` doplněn do formuláře Moduly (byl jen v backendu). Přidán do hardcoded seznamu adaptérů + label, větev params (host/user/password/node), formulářová pole (IP CMI, uživatel, heslo, CAN uzel), načítání při editaci, a při výběru uvr_cmi se typ rovnou nastaví na „sensor". Teď lze UVR zařízení založit přes UI.

## v0.50.0 — UVR16x2/CMI: čtení teplot AKU (observabilita, Fáze 1, read-only). Nový adaptér `uvr_cmi` (stdlib, Basic auth, JSON API /INCLUDE/api.cgi), interní throttle 60 s (CMI limit 1 dotaz/min), povinný sentinel filtr (9999.9 odpojený PT1000 / 16383 chyba ozáření → None), klíčování dle Number (I13 chybí). Mapa pilotu: I3/I2/I1 master H/S/D, I4/I5 slave H/D, I14 ambient. 6 nových metrik (tank_m_top/mid/bot, tank_s_top/bot, temp_ambient) + DeviceType.SENSOR. Dashboard: graf „🌡️ Teploty AKU" (5 nádržových čar na °C ose škálované jen dle nádrží, ambient čárkovaně mimo měřítko; rozsahy 12h–7dní; self-hide bez čidel). Žádné řízení od čidel — Fáze 1 jen měří (zimní kalibrace hystereze TČ). Registrace zařízení: adaptér uvr_cmi, typ sensor, params host/user/password/node.

## v0.49.2 — OPRAVA: planner přebíjel ruční povely + chybějící audit. (1) V tick_planner se ruční override (30 min) kontroloval `now − since`, jenže `since` z get_states je ISO string → TypeError → spolknut except → override se přeskočil → planner do ~10 s přebil ruční vybíjení/Stop. Fix: parse since (string→datetime), jako u spotových evaluatorů. Ruční zásah teď drží MANUAL_OVERRIDE_SEC (30 min), pak planner zase převezme. (2) Audit všude: planner (force_charge/discharge/stop) i winddown nově píšou do command_audit (dřív enqueueovaly tiše). Spirála (force_output → output:planner), spotová pravidla i ruční API už audit psaly. Keepalive (re-tik force á 4 min) se vědomě neauditujе (jen refresh, ne rozhodnutí).

## v0.49.1 — Predikční graf na dashboardu teď ukazuje PLÁN sloupcově: zelené sloupce = nabíjení baterie, červené = vybíjení do sítě (discharge_grid), oranžové = self-use vybíjení; spodní oranžový pás = naplánované běhy spirály (deferrable_on); fialová čárkovaná = SoC trajektorie (už dříve). Vše per hodina, dnešek + zítřek. Hover/title ukazují kW a čas. Vidíš tak, kdy se co spustí/vypne dle predikce — podklad pro ladění. (UI only, čte stávající /api/planner schedule.)

## v0.49.0 — Smart Control: prediktivní planner jako JEDINÝ controller (Dávka A, backend). (1) Spirála/odložitelný výstup vložen do plánu: run_locality volá schedule_spiral_binary() (PV-přebytek → nejlevnější valley), strop jističe jen na importní straně (breaker_kw − zátěž − nabíjení z gridu), zápis deferrable_on do dispatch_schedule. (2) Exekuce: tick_planner kromě baterie spíná i odložitelný výstup (force_output v outputs enginu, eWeLink/relé, edge-trigger). (3) Vlastnictví: evaluate_outputs vynechá výstupy claimnuté zapnutým plannerem (planner_config.spiral_output_id) — reaktivní SoC/přebytek pravidlo se o ně nepere; baterii spotové evaluatory už skipují. (4) Winddown: vypnutí Smart Control → planner_service.winddown() pošle stop baterii (source=planner) i vypne svůj výstup. planner_config rozšířen (jedno místo): spiral_output_id, spiral_target_kwh, spiral_deadline_h, spiral_power_kw, breaker_kw, cycle_margin_czk_kwh; settable přes PUT /api/planner/{id}/config. UI karta + řádek v banneru = Dávka B.

## v0.48.1 — OPRAVA záporné spotřeby v Souhrnu lokality. Diagnóza: load se počítá jako reziduum (FVE + síť − baterie); síť byla OK, ale battery_power = voltage × current bral proud 33134 jako MAGNITUDU (vždy kladnou) — při vybíjení do sítě reziduum spadlo pod nulu. Fix u zdroje: Solis adaptér teď bere znaménko ze směrového registru 33135 (0=nabíjení,1=vybíjení) → battery_power + nabíjení / − vybíjení (helper _battery_power), platí pro oba packy (paralelně). Propíše se i do účtování (bat_net) a load_forecast. Pojistka: load = max(0, …) v souhrnu (okamžitý i graf) + warning při záporné hodnotě. Pozn.: dnešní cons_today_kwh bude přesné až po dni nasbíraných opravených dat.

## v0.48.0 — Chytré řízení, výpočetní jádro (SMART-CONTROL §10/1–4). Nový modul ems/planner/amplitude.py (čisté, testované funkce): find_amplitudes() = nejlevnější souvislá VALLEY okna na efektivní import ceně + nejdražší PEAK okna na export ceně (práh percentilem); schedule_spiral_binary() = 6 kW spirála jako binární deferrable load (PV přebytek → nejlevnější valley, plní do energy_target před deadline, respektuje strop jističe); energy_from_temp() pro cíl v °C. Efektivní cena (bod 1) se bere z existující pricing.cost.price_czk_kwh (SPOT = spot+marže+dist+levies / VT-NT = obchodní dvoutarif; distribuce flat). Sizing baterie (bod 4) už řeší greedy planner. Napojeno: service.amplitudes() + GET /api/planner/{id}/amplitudes (params spiral_target_kwh, spiral_power_kw, spiral_deadline_h, breaker_kw). UI karta „Chytré řízení" + řádek v banneru + winddown rozšíření = další krok.

## v0.47.3 — OPRAVA: vypnutí zatržítka spotové automatiky (vybíjení/nabíjení/předchystání) nyní akci skutečně ZASTAVÍ. Dosud kolektor vypnuté pravidlo přestal vyhodnocovat, ale poslední force_discharge/charge na měniči zůstal (nikdo neposlal stop). Nová útlumová pasáž evaluate_spot_winddown: u pravidel s vypnutou funkcí, ale stále nastaveným příznakem aktivity, pošle stop a příznak vyčistí (do ~10 s od uložení). Respektuje ruční/plánovačem řízené moduly (nezasahuje).

## v0.47.2 — OPRAVA znaménka grid_power (kritická). Solis má grid_power ZÁPORNÉ = dodávka do sítě (export), KLADNÉ = odběr — opak dosavadního předpokladu. Důsledek: přebytkové pravidlo (spirála/bojler) vidělo „export 0" i při reálném přetoku 9,23 kW → celý den nesepnulo a měnič se ořezával. Opraveno: _loc_telemetry export_kw = max(0, −grid_power); _grid_import_sustained (≥ práh) = min(grid_power) ≥ kw·1000; _grid_export_sustained (≤ práh) = max(grid_power) ≤ kw·1000. Prahy v UI zůstávají v konvenci dashboardu (+odběr / −dodávka).

## v0.47.1 — Spotový PLÁN na dashboardu: v pruhu řízení (pod názvem lokality) se u zapnutých spotových pravidel vypisuje předpověď — 🔻 Vybíjení do sítě od–do (s průměrnou cenou), ⚡ Předchystání (nejlevnější slot) a 🔋 Nabíjení (levný spot). Endpoint /api/control/spot-plan počítá okna z budoucích 15min slotů + pravidel on-demand → reflektuje uložení pravidla i nové ceny. Obnova á 5 s.

## v0.47.0 — (1) Řízení (Solis): sekce vizuálně oddělené do pod-karet — „🎛 Ruční řízení", „⚙️ Limity a režim", „📈 Spotová automatika". (2) Globální vzhled: admin může ve Vzhledu nastavit aktuální motiv + styl jako VÝCHOZÍ pro všechny uživatele bez vlastního vzhledu (app_settings, /api/settings/global-theme; PUT jen admin). Uživatel bez vlastního motivu ho zdědí (neuloží se mu lokálně); kdo si zvolí vlastní, má přednost.

## v0.46.1 — U podmínek na výkon ze sítě (zapínací i hlídač/vypínací) lze nově zvolit OPERÁTOR ≤ / ≥ (rozbalovátko). Zapínací default ≤, hlídač default ≥ (= dosavadní chování). Engine vybírá podle operátoru _grid_export_sustained (≤) nebo _grid_import_sustained (≥). Důvod/hodnoty v auditu ukazují zvolený operátor.

## v0.46.0 — (1) Auto-NABÍJENÍ ze sítě podle spotu: u pravidla nová sekce „🔋 Auto-nabíjení" – nabij při spot ≤ X (levné/záporné), přestaň při spot > Y (hystereze), výkon kW, strop SoC. Hlavně když FVE nestíhá. force_charge se source=spot, audit/notifikace s důvodem. Vybíjení má přednost. (2) Spínané spotřebiče (SoC): přidána ZAPÍNACÍ podmínka na výkon ze sítě – „zapni, jen když výkon ze sítě ≤ práh (kW) po dobu (min)" (zrcadlo k vypínacímu hlídači; znaménko +odběr/−dodávka, např. −2 = zapni jen při dodávce ≥2 kW). Globální šablony spotřebičů přijdou v dalším kroku.

## v0.45.0 — Předchystání baterie na spotové vybíjení (arbitráž levný→drahý spot). U pravidla vybíjení nová sekce „⚡ Předchystat baterii": v pásmu N h před vysokým oknem najde nejlevnější 15min sloty a nabije ZE SÍTĚ přesně tolik energie, kolik se v okně prodá (cíl SoC dopočítán z výkonu×délka okna, kapacita z konfigurace plánovače, round-trip ~90 %). Ekonomická pojistka: nabíjí jen když (prodej−nákup) ≥ min. rozdíl a nákup ≤ strop. force_charge se source=spot, do auditu/notifikací s důvodem a hodnotami. Plánovač i ruční override mají přednost; vybíjení ve svém okně přebírá řízení. market.future_slots() + sloupce precharge_* na spot_discharge_rules.

## v0.44.4 — Notifikace u řízení (force nabíjení/vybíjení/spirála/stop) teď obsahují i DŮVOD (reason) z parametrů — stejně jako audit. Např. „Vybíjení do sítě – dave-home-solis · 10.0 kW · spot · spot 4200 ≥ zap 4000 Kč/MWh". Spotřebiče důvod v notifikaci měly už dřív.

## v0.44.3 — Hlídač sítě používá CELOU škálu se znaménkem (jako dashboard): + odběr ze sítě, − dodávka do sítě. Odstraněna podmínka „> 0", takže záporný práh funguje: např. −3 = vypni, když dodávka do sítě klesne pod 3 kW; 0.3 = vypni, když nakupuješ > 0,3 kW. Přidán čas zámku „pak nezapínat (min)" (guard_lock_min, default 30) přímo do formuláře. Reason i hodnoty v auditu rozlišují dodávku/nákup.

## v0.44.2 — Hlídač sítě u spotřebičů: pole jen pro KLADNÉ kW (type=number min=0), jasnější popis „vypni, když nakupuješ ze sítě > X kW" + pozn., že reaguje na import (nákup), ne na pokles výroby, a při 0 kW se nevypne. Záporná/nulová hodnota se neuloží (= vypnuto) — dřív zápor (-3) hlídač tiše deaktivoval.

## v0.44.1 — (1) Stránka SPOT: stará Goodwe automatika (formulář + seznam pravidel) schována za zatržítko „Zobrazit stará pravidla automatiky (Goodwe)", default skryté (na Solis se nepoužívá, spot vybíjení je v Řízení). (2) Audit povelů: zatržítko „zobrazit čtení stavu (read_controls)" — defaultně se read_controls SKRÝVAJÍ (filtr na serveru, neplýtvá místem), zapnutím se zobrazí.

## v0.44.0 — Spotové auto-vybíjení do sítě (Solis) přímo v ŘÍZENÍ u měniče. Pravidlo per modul: zapnout při spotu ≥ X Kč/MWh, vypnout při spotu < Y (hystereze), výkon v kW, podlaha SoC (nevybíjí pod ni). Kolektor vyhodnocuje každé kolo (živá cena), pouští force_discharge se source='spot'; plánovač i ruční zásah (override 30 min) mají přednost. Akce se zapisují do auditu (spot:auto) s důvodem i hodnotami; stav modulu ukazuje „· spot". Tabulka spot_discharge_rules. Menu „Automatizace" → „SPOT".

## v0.43.11 — Menu „Automatizace" přejmenováno na „SPOT" (stránka se spotovou cenou a pravidly). Route /automation beze změny.

## v0.43.10 — Zámek hlídače sítě je teď VIDĚT: v tabulce spínaných spotřebičů se u uzamčeného výstupu zobrazí „🔒 uzamčeno hlídačem do HH:MM" + tlačítko Odemknout (POST /api/outputs/{id}/unlock → zruší off_lock_until). Dosud byl zámek jen v DB/textu důvodu.

## v0.43.9 — Hlídač sítě (grid_guard) zpřehledněn: ve formuláři spotřebiče popisek „Hlídač sítě … prázdné = vypnuto", placeholder „vyp". Úprava/uložení výstupu nově ruší případný zámek off_lock_until (takže vyprázdnění hlídače = okamžité odemčení, nečeká se na vypršení). Hlídač je aktivní jen když je vyplněné kW i min > 0.

## v0.43.8 — Audit povelů u spotřebičů zaznamenává NAMĚŘENÉ HODNOTY v okamžiku rozhodnutí (params.values) — u SoC triggeru SoC %, prahy sepni/rozepni, čas, denní okno; u přebytku export kW, práh, SoC, spot. Rozklik řádku má novou sekci „Naměřené hodnoty…". Reason u SoC hystereze je teď srozumitelný: „SoC 94 % ≤ 95 % → vypnuto" / „… v pásmu … → beze změny".

## v0.43.7 — Audit povelů: (1) řádek jde ROZKLIKNOUT (▸) – ukáže důvod rozhodnutí + kompletní parametry a výsledek (JSON). (2) U spotřebičů se do auditu ukládá i DŮVOD (reason) a NÁZEV – sloupec „Co se stalo / důvod" tak rovnou píše třeba „mimo denní okno 06:30–13:29". (3) Sloupec Modul ukazuje NÁZEV (z params.name nebo z mapy modulů/výstupů) + pod ním device ID. Hledání funguje i přes název a důvod.

## v0.43.6 — (1) OPRAVA: kolektor dostal v docker-compose eWeLink proměnné (EMS_EWELINK_*) — dosud je měl jen api, proto spínání spotřebičů hlásilo „eWeLink není nakonfigurován". Po nasazení s `up -d collector` engine ohřev sám vypne. (2) Audit povelů: fulltextové hledání (uživatel/modul/akce/parametry/chyba) + stránkování (50/stránku, Novější/Starší).

## v0.43.5 — Audit povelů teď u neúspěšného povelu ukazuje DŮVOD chyby (z result.error) přímo pod „chyba" — např. text chyby z eWeLink. Pomáhá poznat, proč přepnutí spotřebiče selhalo (offline / autorizace / API).

## v0.43.4 — Spínané spotřebiče (SoC): denní okno „od–do" teď bere i MINUTY (HH:MM, např. 19:33) — vstup je typu čas. Podpora okna přes půlnoc (de<ds). Zpětně kompatibilní se starými celými hodinami. Backend porovnává na minuty (Europe/Prague).

## v0.43.3 — Dashboard: sepnuté spínané spotřebiče (eWeLink/kontakt) se teď ukazují v pruhu aktivního řízení pod názvem lokality — vedle „🔻 Vybíjení do sítě" je „🔌 <název> · sepnuto · od <čas>" (tyrkysový pruh). ControlBanners čte i stav výstupů (is_on/on_since) pro danou lokalitu, obnova á 5 s.

## v0.43.2 — Spínané spotřebiče: po sepnutí/rozepnutí (SoC/přebytek, vč. spirály) se notifikace rozešle HNED (jako u vynuceného nabíjení/vybíjení), ne až za 60 s. (Per-uživatel+lokalita kanály z v0.43.1 vyžadují přebudovaný API kontejner — viz pozn. k nasazení.)

## v0.43.1 — Notifikační kanály jsou nově PER UŽIVATEL + LOKALITA (ne globálně). Kanály (✉️ e-mail / 🖥️ prohlížeč / 📱 mobil-připravujeme) se zaškrtávají u každého uživatele přímo v editaci lokality vedle 🔔. Sloupce notify_email/notify_browser/notify_mobile přesunuty na user_localities; notify_users_for_locality i dispatcher čtou per-lokalita kanály. /api/alerts vrací browser_localities → zvoneček vypaluje browser notifikaci jen pro lokality, kde má uživatel zapnutý kanál prohlížeč. Globální volba kanálů odstraněna z Vzhledu i ze zvonečku (ve zvonečku zůstává jen povolení prohlížeče + test). Styl rozhraní (Klasický/Moderní) ve Vzhledu zůstává.

## v0.43.0 — (1) Řízení: zvýrazněný STAV MODULU v hlavičce (barevný odznak Self-Use / ⚡ Nabíjení / 🔻 Vybíjení do sítě / 🌀 Spirála + zdroj ručně/plánovač), aktualizace á 10 s. (2) Notifikace i u „stop" (návrat do Self-Use) — pokryto „cokoli v řízení". (3) Volba kanálů (e-mail / prohlížeč / mobil-připravujeme) je teď i ve Vzhledu (dřív jen pod zvonečkem). (4) Přepínatelný STYL ROZHRANÍ ve Vzhledu: Klasický (výchozí, beze změny) / Moderní (zkouška — měkčí stíny, zaoblení, vzdušnější panely). Styl je třída na <html>, ukládá se do localStorage → okamžité přepnutí bez rebuildu a bez problému s cache.

## v0.42.0 — Spotřebiče (SoC hystereze) rozšířeny o dvě podmínky pro „spirálu přes eWeLink": (1) DENNÍ OKNO – sepni jen mezi zvolenými hodinami (lokální čas), mimo okno vypnuto; (2) HLÍDAČ SÍTĚ – když se ze sítě bere import > X kW (default 0,5) souvisle déle než Y min (default 15), spotřebič se vypne a uzamkne na guard_lock_min (default 120 min), aby neposkakoval. Tím lze: při SoC ≥ 95 % sepnout spirálu, držet do 80 %, jen přes den a jen dokud to netáhne ze sítě. UI v Řízení → Spínané spotřebiče (trigger SoC) má nová pole. Sloupec off_lock_until.

## v0.41.6 — Grafy: výraznější osa X (nulová linka, silnější a kontrastní var(--fg)) a na ose Y vlevo se vždy vypisuje 0 (tučně), ať je zřejmé, kde leží nula. Sjednoceno napříč TimeChart, MultiChart, ForecastChart i SpotCurve (spotová křivka teď začíná od 0 — korektní sloupcový graf).

## v0.41.5 — Oprava popisu výkonu: ruční výkon je na CELÉ ÚLOŽIŠTĚ (obě baterie dohromady), ne na pack. Zrušen chybný ×2 odhad i popisek „kW / pack" v Řízení (label, tlačítka, status hláška „✓ Vybíjet teď (X kW)") a stejně i text v notifikacích/alertech (operační událost: „X kW" místo „X kW/pack").

## v0.41.4 — Oprava „nejde stopnout vybíjení": zapnutý plánovač okamžitě přebíjel ruční Stop (cur=idle != desired=force_discharge → znovu poslal vybíjení). Nově RUČNÍ PŘEBITÍ: po jakémkoli ručním povelu (Stop/Nabíjet/Vybíjet, source=manual) nechá plánovač modul 30 min na pokoji (EMS_MANUAL_OVERRIDE_SEC), pak se zase ujme. Navíc pojistka: zatoulaný keepalive „force_poke" z doby před Stopem se přeskočí, když už modul neforcuje. Nápověda v Řízení upřesněna.

## v0.41.3 — Notifikace: (1) U lokality (editace) přibyl srozumitelný výpis NA CO chodí upozornění (vynucené nabíjení/vybíjení, spirála, sepnutí spotřebiče, výpadky, test) a KTERÝM kanálem (mail / prohlížeč i na jiné kartě / mobil-připravujeme). (2) E-mail u operací chodí HNED — po vynucené operaci se rozeslání spustí okamžitě (ne až za 5 min) a kontrolní tick zrychlen 5 min → 60 s. Pozn.: operační události mají TTL 60 min, takže staré události se po obnově SMTP zpětně nerozesílají.

## v0.41.2 — Oprava odesílání e-mailů ("Connection lost"): u implicitního TLS (port 465) se teď explicitně vypíná start_tls (aiosmtplib jinak zkoušel STARTTLS přes už šifrované spojení → server spojení položil). Přidán timeout a fallback na druhý režim/port (465/ssl ↔ 587/starttls) + auto-odvození režimu z portu. Navíc tlačítko „🔔 Poslat testovací notifikaci" v zvonečku (okamžitá událost + hned rozešle e-mail) a zrychlení obnovy zvonečku 180 s → 30 s, aby browser notifikace přišly rychle.

## v0.41.1 — Notifikace o důležitých OPERACÍCH: nový modul operačních událostí (ems/alerts/db.py, tabulka operational_events). Zaznamenává se vynucené nabíjení/vybíjení/spirála (kolektor) a sepnutí/rozepnutí spínaného spotřebiče (outputs engine). Události se na ~1 h zařadí mezi výstrahy → projeví se v zvonečku ⚠, browser notifikaci i e-mailu (stejný dispatcher + dedup). alerts.collect_for_user/locality teď zahrnují i eventy. Bez změny frontendu (vše jede stávající cestou výstrah).

## v0.41.0 — Notifikace krok 1: volba kanálu per uživatel (e-mail / prohlížeč; mobil připravujeme) + reálné doručování. Do `users` přidány `notify_email`/`notify_browser`, dedup tabulka `notification_log`. Kolektor `tick_notify` (à 5 min) rozesílá nové výstrahy (zatím výpadky) e-mailem opt-in uživatelům lokality (user_localities.notify) přes existující SMTP. Prohlížeč: zvoneček ⚠ při nové výstraze vypálí Notification (když je appka otevřená a kanál povolený), s tlačítkem „Povolit upozornění v prohlížeči". Volba kanálů + povolení je v dropdownu zvonečku. API: PUT /api/auth/me/notify; alerts.collect_for_locality; localities.notify_users_for_locality vrací i kanály.

## v0.40.2 — (1) Souhrn lokality na dashboardu: u „ze sítě"/„do sítě" přibyl OKAMŽITÝ výkon v kW (import/export z grid_w) vedle denní energie, s ikonou stožáru (tower) pro jasnou identifikaci sítě. (2) Řízení (Solis): vyjasněno, že ruční výkon se zadává v kW NA JEDEN battery pack — u 2 packů je celkový výkon ≈ 2× (5 kW/pack → ~10 kW celkem); přidán živý odhad „≈ X kW celkem" a popisky tlačítek. Bez změny backendu (grid_w už API vracelo).

## v0.40.1 — Caddy: externí projekty (mimo EMS repo, např. playcup.online) už nemizí po updatu. Hlavní Caddyfile dostal `import /etc/caddy/sites/*.caddy`, compose mountuje `./sites`, a deploy/tar fragmenty `infra/sites/*.caddy` NIKDY nepřepisuje (vyloučené z balíčku). Doc INFRA-FRANTA aktualizován. (Bez změny aplikace.)

## v0.40.0 — Oprava řízení Solis (vybíjení + jednotky + deadman): (1) PŘÍMÉ VYBÍJENÍ opraveno — výkon vybíjení musí jít do registru 43129 (ne 43136, ten je jen pro nabíjení); set_force teď píše výkon do správného registru podle směru. (2) Jednotka výkonu potvrzena: 43136/43129 = 10 W na jednotku (kW×100); UI v Řízení i banner na dashboardu teď v kW; default ruční výkon 5 kW. (3) Deadman switch: 43135 se po ~5 min sám nuluje → kolektor každé 4 min „přiťukne" aktivní force (tick_force_keepalive + akce force_poke), aby vynucené nabíjení/vybíjení nespadlo. (4) Plánovač teď posílá force s výkonem odvozeným z plánu (battery_kw → registr), vybíjení přes 43129. Zdroj: oficiální Solis Modbus + empirická kalibrace (1000→10kW).

## v0.39.1 — Oprava přesunu zúčtování: tabulka „Zúčtovací období" VRÁCENA na konec dashboardu (pod karty zařízení). Do administrace Lokality přesunuto NASTAVENÍ zúčtovacího období (začátek, délka, limit přetoků, baseline, cenění, e-mail upozornění) jako sekce BillingSettings v editaci lokality. Samostatná stránka /billing zrušena (redirect → /localities), položka v menu odebrána, průvodce upraven.

## v0.39.0 — (1) „Zúčtovací období" přesunuto z dashboardu do administrace Lokality (BillingTable jako sdílená komponenta, per lokalita v editaci). (2) Notifikace vázané na uživatele+lokalitu: do user_localities přidán sloupec `notify`; v editaci lokality má každý přiřazený uživatel zaškrtávátko 🔔 notifikace (uživatel dostává jen z lokalit, kde to má zapnuté). API PUT /admin/localities/{id}/users/{uid}/notify; db.notify_users_for_locality (kdo má dostávat). Doručování (web push do mobilu/prohlížeče) je další krok.

## v0.38.3 — (1) Dashboard: stavové pruhy (např. „Vybíjení do sítě (výkon 1000)") přesunuty z karty zařízení úplně nahoru pod název lokality (ControlBanners pro celou lokalitu, ukáže i modul + zdroj). (2) Řízení: centrální souhrn „🧭 Co ovlivňuje tuto lokalitu" na začátku každé lokality — stav plánovače + aktuální akce, aktivní vynucené zásahy, spotová pravidla (s indikací „přebírá plánovač" + odkaz na Automatizaci) a spínané spotřebiče. Read-only přehled, detailní editace v panelech pod ním.

## v0.38.2 — Spínací výstupy přesunuty do ŘÍZENÍ jako "Spínané spotřebiče" (per lokalita): panel s formulářem (eWeLink/kontakt střídače, spouštěč SoC nebo přebytek/spot) + tabulka se stavem, testem zap/vyp, úpravou a mazáním; lokalita se bere z sekce (bez výběru). Samostatná stránka /outputs i /contact teď přesměrují do Řízení, položka v menu odebrána, průvodce (Tour) aktualizován. Nápověda v Řízení doplněna o spínané spotřebiče.

## v0.38.1 — UX Řízení a graf: (1) rozbalovací NÁPOVĚDA v Řízení polopaticky vysvětlí plánovač/ruční řízení/limity/bezpečnost; (2) načtení stavu z měniče se KEŠUJE per modul (15 min) — při dalším otevření Řízení se nečte znovu ze střídače; hláška "Načtení stavu provedeno" má teď datum a čas (+ "z mezipaměti"); (3) přehledový graf na dashboardu (MultiChart): plovoucí rámeček sleduje kurzor i SVISLE (nahoru/dolů), ne jen vodorovně, aby nezakrýval data.

## v0.38.0 — KROK 6: prediktivní PLÁNOVAČ (greedy MVP). ems/planner: core.plan (self-use + levné nabití + špičkové vybíjení do sítě, rezerva floor), dispatch_schedule, planner_config per lokalita. Panel plánovače v Řízení (zapnout=řídí měnič, povolit vybíjení do sítě, kapacita/SoC/rezerva/limity/horizont). Plán se počítá vždy poradně; řízení opt-in přes frontu (force BEZ syrového výkonu -> na limitech proudu, obejde 43136). Precedence: zapnutý plánovač přebírá řízení, reaktivní spot pravidla se přeskočí + Automatizace ukazuje "⚠ přebírá plánovač". SoC trajektorie v grafu na dashboardu. ADR 0034.

## v0.37.1 — Řízení (Solis) UX: limity/SoC se po otevření AUTOMATICKY načtou živě z měniče (read_controls), ne z DB; "Načíst aktuální z měniče" je teď velké výrazné tlačítko + indikace "čtu…"; u ručního výkonu doplněn popis (syrová hodnota registru); poznámka, že hodnoty jsou živé z měniče.

## v0.37.0 — Řízení přestavěno na strukturu LOKALITA → MODULY. Ruční ovládání (Nabíjet/Vybíjet/Stop) přesunuto z dashboardu jen do Řízení; na dashboardu zůstává jen zvýrazněný stavový pruh. Per modul (Solis) přidáno nastavení LIMITŮ přes frontu: nabíjecí/vybíjecí proud (43012/43013, scale 0.1A — ověřené), SoC backup/force (43024/43030), Self-Use režim (43110), + "Načíst aktuální" (read_controls). Goodwe ovládání zůstává. Per lokalita je místo pro plánovač (krok 6). Adaptér: set_charge/discharge_current, set_soc_backup/force; dispatch + validace rozšířeny. controllable_modules vrací i Solis + lokalitu. 43136 (force power 3f) stále neověřený — testovat opatrně.

## v0.36.0 — (1) OPRAVA zadávání cen: NumField přesunut na úroveň modulu (input se přemountovával -> ztráta fokusu po každé cifře); hodnoty se drží jako text, převod na číslo až při uložení -> jde psát "200" v kuse. (2) Krok 2: sledování aktuálního VYNUCENÉHO STAVU modulu (control_state) — kolektor ho zapisuje po provedení povelu; nápadný PULZUJÍCÍ pruh na dashboardu (⚡ Vynucené nabíjení / 🔻 Vybíjení do sítě / 🌀 Spirála), viditelný i pro ne-ovládací uživatele, s výkonem a časem od. API GET /api/control/states.

## v0.35.0 — Cenový model: versionovaný locality_tariff (valid_from) — fix i spot, dvoutarif VT/NT (NT hodiny), provize z prodeje (~200 Kč/MWh), distribuce VT/NT, přirážka, poplatky, měsíční paušál. Editace cen v Lokalitách. Denní kurz EUR→CZK z ČNB (ems/pricing/fx, cache fx_rate) — pozn. spot je ze zdroje už v CZK, kurz tedy informativní. Graf predikce: pravá osa teď ukazuje REÁLNOU cenu nákupu (Kč/kWh) z tarifu místo syrového spotu. ems/pricing modul (db/fx/cost/routes). ZATÍM BEZ ŘÍZENÍ.

## v0.34.0 — Forecast kroky 4+5: load_forecast (medián hodina-v-týdnu z bilance FVE+síť−baterie, Solis nedává load_power) + NOVÝ GRAF "Predikce 24–48 h" na dashboardu — PV plocha + pásmo nejistoty (levá osa kW), spotřeba, spot (pravá osa Kč/kWh; u pevného tarifu čárkovaně). Graf jen čte cache. API /api/forecast/{id} vrací pv+pásmo, load, spot, pricing_mode. ZATÍM BEZ ŘÍZENÍ (SoC trajektorie/nabíjecí sloupce přijdou s plannerem).

## v0.33.0 — Forecast krok 1: druhý zdroj Forecast.Solar (stejná azimut konvence jako Open-Meteo, žádný přepočet) + průměrování až výsledných řad do source='avg' + PÁSMO NEJISTOTY (pv_w_lo/pv_w_hi = rozptyl zdrojů). Bloky stejné orientace se slučují (1 dotaz/orientaci). Forecast.Solar throttle ~2.5 h (limit 12/hod), při výpadku/limitu fallback na cache nebo jen Open-Meteo. Pojistka v editaci: prázdné "FVE kWp celkem" červeně + Uložit zašedne.

## v0.32.2 — Forecast refresh: konkrétní hláška co schází (kWp vs bloky vs vypnuté) + log kWp/poctu bloku, ať jde příčina rozlišit.

## v0.32.1 — OPRAVA: uložení lat/lon/pv_kwp_total z UI nefungovalo — pole chyběla v Pydantic modelu LocalityUpdate, takže je FastAPI z requestu zahodil ("chybí lat/lon"). Doplněna.

## v0.32.0 — NOVÁ FEATURE: predikce výroby z počasí (čtecí základ). Modul ems/forecast: Open-Meteo provider (global_tilted_irradiance, azimut 0=J/−90=V/+90=Z), PV model P_ac=kWp×GTI/1000×PR×temp_factor se samokalibrací PR proti reálné výrobě, cache tabulky weather_forecast/pv_forecast, konfigurace PV bloků (pv_block: typ normal/bifacial, podíl, směr, sklon). Lokalita: lat/lon/pv_kwp_total + admin v Lokalitách (město fulltextem → geokódování, bloky panelů). API /api/forecast/*. Kolektor přepočítává à 3 h. ZATÍM BEZ ŘÍZENÍ (dispatch/graf/2. zdroj v dalších commitech dle §14). ADR 0033.

## v0.31.22 — OPRAVY: (1) Kč v souhrnu se počítaly za špatný den (server UTC vs pražská půlnoc) -> dnešní spotová cena teď přes stejné pražské okno jako kWh (po půlnoci tedy 0). (2) Výroba v billingu z vlastního denního počítadla měniče (energy_today, max za pražský den), odolné proti výpadkům; fallback integrace pv_power u goodwe.

## v0.31.21 — Billing: Spotřeba se už nepočítá z load_power (Solis ho nedává -> bylo 0), ale z bilance FVE+import−export−Δbaterie (fallback na load_power u goodwe). Vše integrací telemetrie = konzistentní.

## v0.31.20 — Souhrn lokality zpřehledněn: spotřeba „kW / dnešní kWh" (dopočet spotřeby dne z bilance FVE+import−export−Δbaterie), FVE „kW / dnes Σ kWh" pohromadě stejnou barvou, baterie jako ikonka místo textu. aggregate_now vrací cons_today_kwh.

## v0.31.19 — Cenění lokality (spot dle OTE / pevný tarif Kč/kWh) volitelné v Zúčtování. Souhrn lokality: u „ze sítě/do sítě" přibyla cena v Kč. Billing tabulka: sloupce „Cena ze sítě" a „Cena do sítě" (spot z spot_history, nebo tarif). OPRAVA: billing import/export byly prohozené vůči konvenci +import/−export (jako v souhrnu) — sjednoceno.

## v0.31.18 — Souhrn lokality: na konci přibyla dnešní energie ZE sítě (import) a DO sítě (export) — integrace grid_power přes dnešek (mezery > 120 s se nezapočítají). aggregate_now vrací import_kwh/export_kwh. Read-probe doplněn o kandidáty denní energie sítě 33169–33180 (k pozdějšímu ověření z měniče).

## v0.31.17 — Graf „Souhrn lokality": série Spotřeba lokality nově jede z POČÍTANÉ spotřeby (load = Σ FVE + Σ síť − Σ baterie per bucket), takže funguje i bez přímého load_power (Solis 3f). aggregate_history podporuje virtuální metriku „load".

## v0.31.16 — Řízení Solis přes portál (fáze C): povelová FRONTA (control_queue) vyřizovaná kolektorem (drží jediné Modbus spojení) — dispatch force_charge/force_discharge/stop/set_work_mode/write_holding/read_holding. API POST /api/control/{id}/command + GET /api/control/command/{id}. Ovládací panel na dashboardu (gating dle control_enabled + oprávnění control): Nabíjet/Vybíjet teď (syrový výkon — scale ověřujeme), Stop, potvrzení + polling stavu. Výkon 43136 scale zatím syrový.

## v0.31.15 — Souhrn lokality: výrazná aktuální SPOTŘEBA (dopočet z bilance FVE + síť − baterie), přejmenováno „součet" -> „FVE". aggregate_now vrací load_w/grid_w/battery_w.

## v0.31.14 — Řízení (fáze C, krok 1): zápisová vrstva adaptéru Solis — write_holding s ověřením zpětným čtením, set_force(0/1/2 + výkon), set_work_mode; read_holding pro stav. Nový write-probe (ems.adapters.solis.wprobe) pro BEZPEČNÉ ověření řídicích registrů na reálném kuse (čte stav; zápis jen explicitně + potvrzení). ADR 0008. UI/API ovládání až po ověření registrů.

## v0.31.13 — UI: ikony u veličin (teploměr u teploty atd.) v editaci i na dashboardu, veličiny seskupené (FVE / Síť / Měnič / Baterie 1/2) v editaci i dashboardu, nová sekce „Ovládání a konfigurace" se zatržítky (zápisová vrstva = příprava, fáze C; ukládá se do control_enabled). Sdílené definice web/src/metrics.js + komponenta Icon.jsx. control_enabled odfiltrován z konstruktoru adaptéru.

## v0.31.12 — Souhrn lokality „dnes Σ": přednostně bere energy_today z měniče (sám si ho počítá -> odolné proti výpadkům kolektoru), fallback max−min energy_pv_total. Obsahuje i v0.31.11 (fix hidden_metrics).

## v0.31.11 — OPRAVA: display-only param `hidden_metrics` (z volby „Co zobrazovat") se cpal do konstruktoru adaptéru a shazoval připojení každý cyklus (modul neaktivní). Nyní se u všech adaptérů odfiltruje.

## v0.31.10 — Solis: když měnič odmítne blok (neimplementovaný registr v rozsahu), čtení blok automaticky rozpůlí a dojede zbytek — jeden vadný registr neshodí ostatní. Za normálu pořád 5 dotazů/cyklus.

## v0.31.9 — Solis: HROMADNÉ čtení v blocích (5 dotazů/cyklus místo ~20) — řeší pády/neaktivitu při mnoha veličinách (měnič/stick nedával rychlé jednotlivé dotazy). Přidána teplota měniče (33093). Teplota Bat2 přehozena na 34282 (34281 vracelo nesmysl). Teploty znaménkové (s16).

## v0.31.8 — Solis hybrid čte i: dnešní energii, 3f síťová napětí L1/L2/L3, SOH a teplotu obou baterií (vše ověřené registry §9/§10). Katalog v editaci doplněn — 21 veličin (počitadlo zčervená nad limitem 20).

## v0.31.7 — Editace modulu: checklist veličin ve sloupcích (3–4 dle šířky) + kompletní katalog co umíme u daného hybridu/typu sledovat; limit 20 zatržených (počitadlo + text „další za příplatek", přes limit nejde zaškrtnout).

## v0.31.6 — Hybrid baterie per-pack: napětí/proud/výkon zvlášť pro Bat1 i Bat2 (místo matoucího součtového proudu). Editace modulu: checklist „Co zobrazovat" (z reálně měřených veličin) — skryté metriky se neukazují na dashboardu (uloženo v params.hidden_metrics).

## v0.31.5 — Hybrid Solis: SOC obou baterií zvlášť (battery_soc_1/2) vedle průměru; volba „Počet baterií" (Auto/1/2) — auto zahrne pack jen když reálně odpovídá. Registry z probe potvrzeny (PV 33057, síť 33130, pack1 331xx, pack2 342xx).

## v0.31.4 — Stránka Moduly: barevná tečka aktivity (zelená/červená dle čerstvé telemetrie) + sloupec Lokalita (vyplněný, pokud je modul přiřazen). Seznam se obnovuje každých 10 s.

## v0.31.3 — Solis: čtení odolné proti pádu socketu (jeden vadný registr neshodí hybrid/pack2) + diagnostika `python -m ems.adapters.solis.probe`. Dashboard: neaktivní moduly jen když mají lokalitu; výběr lokality fulltextem s pamatováním poslední (hlavně pro adminy).

## v0.31.2 — Nový typ zařízení „hybrid": jeden modul ukáže celý střídač (FVE + síť + energie + baterie agregovaně přes oba packy). Solis emituje vše najednou; device_type už nic neomezuje (souhrn jde dle metrik). Backup/load 3f registry zatím nepotvrzené.

## v0.31.1 — Editace modulu v UI („Upravit": změna IP/portu/názvu přes PATCH) + kolektor reconnectuje modul při změně parametrů za běhu (~10 s, bez restartu). Obsahuje i v0.31.0 (solis adaptér).

## v0.31.0 — Nový čtecí adaptér „solis" (Solis S6-EH3P50K-H, Modbus TCP přes pymodbus): stejná kanonická pole i znaménka jako goodwe (grid otočen, battery_power=U*I), 2 battery packy, registrace ve factory + UI dropdown s popisnými labely. Read-only.

## v0.30.8 — docs/INFRA-FRANTA.md bod 7: po tar -xzf nutný RESTART Caddy (ne reload) kvůli inode; deploy.sh to dělá sám.

## v0.30.7 — Caddyfile všechny 4 domény (teraems.com, tipomat.net, narozeniny.eu, plakatovaciplocha.cz) na jména kontejnerů; pravidla infry uložena v docs/INFRA-FRANTA.md.

## v0.30.6 — Caddy: reverse_proxy na JMÉNO KONTEJNERU (infra-web-1, tipomat_app) — odstraňuje kolizi aliasu „web" na sdílené edge síti; + dynamický re-resolve (refresh 10s). Toto je správná verze místo v0.30.5.

## v0.30.5 — Caddy dynamicky re-resolvuje upstreamy (dynamic a, web i tipomat_app, refresh 10s, resolver 127.0.0.11) — konec 502 po recreate/restartu (stale IP).

## v0.30.4 — Safe-area pro mobilni appku: .topbar padding-top + height calc(58px + env(safe-area-inset-top)), body spodni inset. V prohlizeci beze zmeny (env()=0). Zapeceno v repo styles.css.

## v0.30.3 — Caddy: teraems.com + tipomat.net (reverse_proxy tipomat_app:8000), Caddy na sdílené externí síti „edge". Zapečeno v repu.

## v0.30.2 — EMS čistě jen teraems.com (narozeniny.eu/edge odebráno z repa); privacy.html zachováno.

## v0.30.1 — narozeniny.eu (tipomat) zapečeno do infra/Caddyfile + Caddy připojen na sdílenou externí síť „edge" (přežije deploy, oddělené projekty).

## v0.30.0 — Zásady ochrany soukromí (/privacy.html) pro Google Play.

## v0.29.4 — Ikony: logo zvětšeno na maximum (Chrome favicon, iOS, Android adaptivní v rámci bezpečné zóny) — lépe čitelné v malém.

## v0.29.3 — Splash: „TERA EMS" celé v zelené (značková barva).

## v0.29.2 — Splash: „TERA EMS" jednotně světle (bez zeleného EMS), zelené jen iniciály E·M·S v podtitulu.

## v0.29.1 — Web favicon + manifest (ikona v Chrome/záložce, „přidat na plochu") a splash s rozepsanou zkratkou E·M·S (Energy Management System).

## v0.29.0 — Ikona a splash aplikace (mobile/assets): blesk v oblouku, zelená na tmavém pozadí; z předlohy 1024px se přes @capacitor/assets vygenerují všechna rozlišení pro Android i iOS.

## v0.28.1 — nginx: index.html se necachuje (appka/prohlížeč hned vidí novou verzi po nasazení), hashované assety cachovány natrvalo.

## v0.28.0 — Responzivní design pro mobil: menu se na úzké obrazovce skládá do ☰ (nav + účet), skryté nepodstatné prvky, tabulky se rolují vodorovně, žádné přetékání mimo obrazovku.

## v0.27.0 — Přidán mobilní obal Capacitor ve složce mobile/ (Android + iOS), varianta B: appka načítá živý web teraems.com. Server/web build nedotčen.

## v0.26.1 — Spínací výstupy: vyhledávací (fulltext) rozbalovací pole u Zařízení a Lokality, bez ohledu na diakritiku.

## v0.26.0 — Spínací výstupy: sjednocení kontaktů střídače a eWeLink spínačů; spouštěče SoC hystereze i přebytek/FVE + levný/záporný spot (sepnutí spirály přes eWeLink) s hysterezí a min. dobou sepnutí.

## v0.25.0 — Dashboard: u názvu lokality živý souhrn (součet výkonu FVE kW, baterie %, dnešní výroba kWh).

## v0.24.2 — Řízení/Automatizace nabízí bateriové ovládání jen u měničů s baterií (auto-detekce dle battery_soc); grid-tie GW10K-DT se už nezobrazuje jako řiditelný.

## v0.24.1 — Vzhled: ukládání vlastních motivů pod názvem (knihovna „Moje uložené motivy") a návrat k nim.

## v0.24.0 — Vzhled: přednastavené barevné motivy uložené u uživatele (Půlnoc/Břidlice/Karbon/Oceán/Světlý) + základní editor vlastního motivu.

## v0.23.0 — Automatizace: editace pravidel + hystereze nabíjení (soc_start → soc_max), např. nabíjet jen pod 50 % a dojet do 100 %.

## v0.22.5 — Tlačítko „teď" v ovládání grafů přesunuto vlevo od šipek, aby se při posouvání času šipky neposouvaly pod kurzorem.

## v0.22.4 — Oprava časového pásma spotových slotů: stavějí se v Europe/Prague (ne v UTC kontejneru), takže graf i aktuální slot sedí s reálným časem.

## v0.22.3 — Spotový graf: hover svislá čára s datem, časem a cenou (jako ostatní grafy).

## v0.22.2 — eWeLink: oprava zapínání/vypínání (dvojí JSON kódování) a výpisu zařízení (num=0 místo nefunkčního beginIndex).

## v0.22.1 — eWeLink: výpis zařízení napříč všemi rodinami/domácnostmi + stránkování (dřív se ukazovala jen jedna rodina).

## v0.22.0 — eWeLink přes OAuth2 (tlačítko Připojit, token v DB s auto-obnovou), výpis a on/off ovládání Sonoffů.

## v0.21.0 — HTTPS přes Caddy (Let's Encrypt) pro teraems.com; reverzní proxy na web kontejner. Odemyká OAuth2 pro eWeLink.

## v0.20.1 — Souhrn lokality: klik na popisek skryje/zobrazí řadu (přepočte osu), přidána řada Baterie.

## v0.20.0 — Grafy: hover svislá čára u kurzoru s časem a hodnotou (MultiChart ukáže všechny řady naráz).

## v0.19.1 — deploy.sh na konci restartuje web (nginx), aby po přegenerování api nedržel starou IP (konec opakovaných Bad Gateway).

## v0.19.0 — Oznámení odstávek: hodina běhu (EMS_OUTAGE_HOUR) a opakování ve dnech (EMS_OUTAGE_REMIND_DAYS) v .env; úvodní mail + připomínky až do odstávky (řízeno last_notified); kolektor dostal SMTP.

## v0.18.1 — Admin může u uživatele změnit Jméno (tlačítko ✎ u jména v seznamu uživatelů).

## v0.18.0 — E-mail přiřazeným uživatelům při nové plánované odstávce (edge-trigger na nově zjištěné odstávky, denně i při „Načíst teď").

## v0.17.1 — Pevné DNS (1.1.1.1/8.8.8.8) pro api a collector kontejnery, aby dosáhly na ČEZ (jinak „name resolution" chyba uvnitř kontejneru).

## v0.17.0 — Průvodce systémem: po prvním přihlášení provede klikacími kroky, přepíná stránky a zvýrazňuje menu; znovu spustitelný tlačítkem „Průvodce".

## v0.16.1 — Graf zařízení se po výběru veličiny bez dat neschová celý, ukáže ovládání + hlášku (snazší dostat se k SoC).

## v0.16.0 — Dashboard: klikací dlaždice přepínají metriku grafu (vč. SoC baterie), barva křivky dle veličiny.

## v0.15.3 — Předání EMS_SMTP_FROM_NAME do api kontejneru v docker-compose (jinak se proměnná z .env nedostala dovnitř).

## v0.15.2 — Konfigurovatelné jméno odesílatele e-mailů přes EMS_SMTP_FROM_NAME (výchozí „TERA EMS").

## v0.15.1 — Menu „Kontakt" přejmenováno na „Spínací kontakty"; stránka připravena na další spínané výstupy (eWeLink/Olimex) a spouštěče.

## v0.15.0 — Výstrahy v liště: trojúhelník s počtem výstrah scoped na lokality uživatele, generický agregátor (zatím odstávky), endpoint /api/alerts.

## v0.14.0 — Plánované odstávky distribuce (ČEZ): identifikace u lokality (EAN/elektroměr/adresa, priorita), denní stahování, zobrazení v adminu.

## Stav

- **Monitoring** reálných Goodwe měničů (ET hybrid + DT grid-tie).
- **Identita a RBAC** (v0.2): přihlášení (JWT), role viewer/operator/admin, oprávnění `read`/`control`/`admin`, správa uživatelů.
- **Registr modulů v DB** (v0.3): správa zařízení/modulů z admin UI, živá rekonciliace bez restartu kolektoru, migrace z devices.yaml.
- **Řízení / zápis do měniče** (v0.4): povelový kanál s ověřením (read-back) a auditem, oprávnění `control`. První povel: režim baterie Goodwe ET — vynucené nabíjení / normální režim.
- **Automatizace dle spotové ceny** (v0.5): pravidlo „levný spot → nabíjej", zdroj cen OTE + ruční test, audit automatických povelů, samoopravné edge-triggerem. První VPP chování.
- **Správa hesel** (v0.6): změna vlastního hesla, admin reset, zapomenuté heslo přes e-mail (Forpsi SMTP), profilová pole (e-mail, jméno).
- **Spínání kontaktu dle SOC** (v0.13.0): suchý kontakt (relé) měniče se sepne na horní mezi SOC a rozepne na dolní mezi (hystereze, např. 100/95 %); stránka „Kontakt" s nastavením mezí, zapnutím a ručním testem. Goodwe ET přes load_control_switch.
- **Nula při výpadku dat** (v0.12.4): u výkonových veličin (pv/load/grid) se při mezeře v datech (výpadek spojení se střídačem) vloží nula místo šikmé interpolační spojnice — graf spadne na 0 a po obnově se zvedne.
- **Uvítací a reset e-maily** (v0.12.3): po založení uživatele (s e-mailem) přijde brandovaný uvítací e-mail TERA EMS s odkazem na nastavení hesla; tlačítko „Reset hesla" v adminu pošle uživateli e-mail s odkazem (heslo při tvorbě je nepovinné).
- **Zúčtovací období + přetoky** (v0.12.0–0.12.1): per lokalita nastavení období (start dle ČEZ, délka, limit přetoků); na dashboardu tabulka po měsících (výroba/spotřeba/přetoky/odběr) + součet za období + pruh přetoky vs. limit; po konci období od nuly. V adminu lze doplnit dodávku/odběr před spuštěním měření (přičte se k období). Znaménko sítě: kladné = dodávka.
- **Posun času šipkami + datum** (v0.11.0–0.11.1): grafy (zařízení i souhrn lokality) se posouvají šipkami ◀ ▶ vždy o jeden aktuálně nastavený úsek (délku okna); nad grafem je čitelný popisek datum/čas rozsahu a tlačítko „teď".
- **Souhrnný graf lokality** (v0.10.0): dashboard seskupený podle lokality, souhrnný víceřadý graf — součet výroby FVE + spotřeba lokality + odběr/dodávka do sítě (řady dle dostupných dat), okno 6 h–30 dní.
- **eWeLink/Sonoff (test)** (v0.9.0): připojení na eWeLink cloud, admin výpis zařízení (online, vypínač, příkon). První integrace chytrých zařízení; ovládání a telemetrie navazují.
- **Lokalita a stav na dashboardu** (v0.8.1): u zařízení se zobrazuje lokalita a tečka zelená (aktivní) / červená (neaktivní, žádná čerstvá data); neaktivní zařízení už nevisí na „Načítám".
- **Čtvrthodinová křivka + okno** (v0.8.0): spotová křivka v 15min rozlišení (trh OTE), historie ve `spot_history`, tlačítka +/− pro okno den→30 dní; OTE endpoint čtvrthodinový s fallbackem na hodinový.
- **Grafy s osami a oknem** (v0.7.2): graf výkonu na dashboardu má osy čas/výkon a tlačítka +/− pro zpětné okno 6 h–30 dní (agregace přes time_bucket); spotová křivka má popisky os (hodiny / Kč/MWh).
- **Cenová křivka dnes+zítra** (v0.7.1): vizualizace hodinových spotových cen s vyznačením, kdy by automatika nabíjela/vybíjela; „zpět na živý feed" stáhne cenu okamžitě.
- **Vybíjení do sítě dle ceny** (v0.7): pravidlo „prodávej draze" (ECO_DISCHARGE) vedle „nakupuj levně"; engine agreguje pravidla na zařízení (žádný konflikt), spodní SoC chrání baterii.
- **Lokality a párování** (v0.6.1): správa lokalit, vazba zařízení→lokalita a uživatel↔lokalita (M:N), profil uživatele (telefon, poznámka).
- React SPA frontend (přihlášení, dashboard, řízení, automatizace, lokality, správa modulů a uživatelů, změna hesla).

### Role a oprávnění
- **viewer** — `read`: jen dashboard.
- **operator** — `read` + `control`: dashboard + Řízení.
- **admin** — vše + Moduly + Uživatelé.

### Přihlášení

Při prvním nasazení `deploy.sh` vytvoří admina a vypíše heslo (`admin / <heslo>`).
Role: **viewer** (jen čtení), **operator** (čtení + budoucí řízení), **admin** (vše + správa uživatelů).
Změnit/založit uživatele: web → Uživatelé (jen admin).

## Rychlý start (bez DB, bez VPN)

Rozjede celý sběr v mock režimu (simulovaný měnič) a vypisuje na stdout:

```bash
python -m venv .venv && source .venv/bin/activate
pip install -e ".[all]"
cp devices.example.yaml devices.yaml   # uprav: adapter: mock
make run-mock
```

## Celý stack (TimescaleDB + API + web)

```bash
cp devices.example.yaml devices.yaml
docker compose -f infra/docker-compose.yml up -d --build
# web:  http://localhost:8080
# API:  http://localhost:8080/api/health   (přes nginx proxy)
```

## Nasazení na Debian stroj (např. 192.168.6.209)

Na čistém Debianu stačí dva skripty:

```bash
# 1) Instalace Dockeru (jednorázově, jako root)
sudo bash scripts/setup-debian.sh
#    pak se odhlas a přihlas, ať se projeví členství ve skupině docker

# 2) Nasazení stacku
bash scripts/deploy.sh
```

`deploy.sh` při prvním běhu vytvoří `devices.yaml` v **mock** režimu (běží hned, bez VPN) a `.env` s náhodným heslem databáze. Po nahození:

- Web: `http://192.168.6.209:8080`
- API zdraví: `http://192.168.6.209:8080/api/health`
- Swagger UI: `http://192.168.6.209:8000/docs`

Služby mají `restart: unless-stopped`, takže se po rebootu stroje samy nahodí.

```bash
docker compose -f infra/docker-compose.yml ps                  # stav
docker compose -f infra/docker-compose.yml logs -f collector   # živé logy sběru
docker compose -f infra/docker-compose.yml down                # zastavit
```

### Upgrade běžícího pilotu na novou verzi

```bash
# rozbal nový tar přes /opt/ems, pak:
cd /opt/ems
docker compose -f infra/docker-compose.yml up -d --build
```

DB volume zůstává; tabulka `users` se vytvoří automaticky při startu API.
Pokud `.env` nemá `EMS_JWT_SECRET`/`EMS_ADMIN_PASSWORD`, doplň je (nebo smaž `.env` a nech `deploy.sh` vygenerovat nové).

## Připojení reálného měniče

1. Zprovozni síťový přístup k domácí síti (zatím OpenVPN, později edge HW — Raspberry).
2. Zjisti lokální IP měničů a ověř komunikaci:
   ```bash
   python scripts/discover.py 192.168.1.10        # UDP 8899
   python scripts/discover.py 192.168.1.10 --port 502   # Modbus TCP (LAN dongle V2)
   ```
3. Sensor ID z výpisu zkontroluj proti `ems/adapters/goodwe/mapping.py` (případně doplň).
4. V `devices.yaml` přepni `adapter: mock` → `goodwe` a doplň `host`.

## Architektura v kostce

```
[zařízení] → adaptér → kanonický model → sink → TimescaleDB → API → web/mobil
```

- **Jádro** (`ems/core`) — kanonický model + rozhraní adaptéru/sinku. Nezná žádný konkrétní protokol.
- **Adaptéry** (`ems/adapters`) — překlad nativního protokolu do modelu. Goodwe (ET i DT) + mock.
- **Sinky** (`ems/sinks`) — kam se zapisuje: stdout (dev), TimescaleDB (provoz). Místo pro pozdější message bus.
- **Kolektor** (`ems/collector`) — pollovací smyčka, odolná vůči chybě jednoho zařízení.
- **API** (`ems/api`) — REST nad uloženou telemetrií.
- **Web** (`web`) — dashboard. Mobil (Android/iOS) přijde později nad stejným API.

## Přidání nového typu zdroje

1. Nový adaptér v `ems/adapters/<typ>/` implementující `TelemetryAdapter` (connect/read/close).
2. Mapování nativních veličin na `Metric` z kanonického modelu.
3. Zaregistruj jméno adaptéru v `ems/collector/config.py:build_adapter`.

Jádro ani úložiště se nemění.

## Struktura

```
ems/
  core/        kanonický model + rozhraní
  adapters/    goodwe (adapter, mapping, mock)
  sinks/       stdout, timescale
  collector/   config + pollovací smyčka
  api/         FastAPI
web/           dashboard
infra/         docker-compose, DB schéma, Dockerfile
scripts/       discover.py
docs/          architektura, ADR, doménový katalog
```

## Licence

MIT (placeholder — uprav dle potřeby).
