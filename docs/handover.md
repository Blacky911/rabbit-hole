# Handover – Rabbit Hole (stav k 25. 12. 2026, v0.20.0 – díra se šrotem, opravy zbroje, sumky po zbraních, Volné hraní = farma + Přežití, Aréna zrušená)

Dárková webová hra pro studentku zootechniky (bakalářka o jatečné výtěžnosti králíků). Three.js + TypeScript + Vite,
vše procedurální (modely, zvuky, hudba), CZ + EN, ovládání myš/klávesnice i gamepad (hraje se i na ASUS ROG Ally).

- Repo: https://github.com/Blacky911/rabbit-hole (větev `main`, push = GitHub Actions deploy na Pages)
- Živá verze: https://blacky911.github.io/rabbit-hole/ (verze + datum + commit na úvodní obrazovce a v pauze)
- Termín dárku: 23. 12. 2026
- Zadání a data: `zadani.txt` (jen lokálně, není v repu), `docs/data-plemena.md`, plán: `docs/roadmap.md`

## Jak se pracuje (zavedený postup – dodržet)
1. Uživatel posílá číslované seznamy připomínek (česky). Vše opravit/dodělat, nic nevynechat.
2. Otestovat scénáři (viz níže), u vizuálních věcí udělat screenshot a podívat se na něj.
3. Zvednout verzi v `package.json`, odškrtat `docs/roadmap.md`.
4. Commit s identitou `Blacky911 <158000960+Blacky911@users.noreply.github.com>`, zpráva končí:
   ```
   Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
   Claude-Session: <odkaz na aktuální session>
   ```
   Nasazování je schválené (commit + push na `main`). Soukromý e-mail uživatele nikdy nepoužívat.
5. `gh run watch` na deploy, pak ověřit verzi na živém webu:
   `curl -s https://blacky911.github.io/rabbit-hole/ | grep -o 'assets/index-[^"]*\.js' | head -1 | xargs -I{} curl -s https://blacky911.github.io/rabbit-hole/{} | grep -o 'v0\.[0-9]*\.[0-9]* · [0-9-]* · [0-9a-f]*'`
6. Report česky po bodech (co je hotové, co a proč jinak, výsledky testů).

## Testování
- Build: `npx vite build --outDir <scratchpad>/dist --emptyOutDir`
- Server: `npx vite preview --outDir <scratchpad>/dist --port 4173` (spustit na pozadí; hra je na `http://localhost:4173/` – kořen, ne /rabbit-hole/).
  Druhý `vite preview` naráz nejde (zámek) – druhý build servírovat `python3 -m http.server 4174` v jeho složce.
- Scénář: `node tools/shot.mjs http://localhost:4173/ <outdir> <scenario>` (headless chromium, screenshoty do outdir, vypíše chyby konzole).
  `TESTER=1` = verze pro testery (1 období krmení), `BREED=<id> MUTAGEN=<n>` pro `brood`.
- Smyčky pouštět přes `bash -c "..."` (zsh nerozděluje parametry).
- Headless běží pomalu (dt je omezeno na 0,05 s) – čekat přes `waitForFunction`/smyčky, ne pevné pauzy.
- Regresní sada: `full`, `full` s TESTER=1, `finalday`, `elders` (občas flaky – zopakovat; totéž `padtest` a `full` při souběhu více testů – pouštět testy po jednom), `inv`, `save`, `r6`, `r7`, `r8`, `r8fetch`,
  `r8scene`, `r9`, `r9reload`, `r10env`, `r10hunt`, `r10mutants`, `r10specials`, `brood` pro všech 9 plemen, `node tools/padtest.mjs <url> <out>`,
  `MODE=free crouch` (přikrčení, plachost zvěře, obcházení budov), `MODE=free gear2` (moduly, váha, migrace, luk a šípy), `MODE=free gearlook` (výbava na postavě), `FROM=x,z TO=x,z KIND=deer MODE=free wilddbg` (trasa zvířete), `MODE=free farm` (farma: start, krmení, noci, vrh, křížení, odstav, prodej, rozbor, reload), `node tools/padfarm.mjs <url> <out>` (farma gamepadem). `MODE=<režim>` v `shot.mjs` klikne na kartu režimu, `ARENA_ALL=1` zaškrtne „Verze pro testery“. Scénáře Arény a Přežití (arena, survival, survdbg, squash v Přežití, padarena, padsurv) jsou smazané s režimy.
- `r16` (telefon, výběr plemene, inventář, úložiště, ryby, luk, zvěř – 30 kontrol OK/FAIL), `r16look` (podlaha domu, prut s navijákem).
- v0.20.0: `r20story` (díra + kopání, skříň, provaz ze sena, opravy, sumky, legenda mapy), `MODE=free r20free` (+ `TESTER=1`: ukazatele, zbraně, kód trezoru, útočná zvěř, omdlení, nájezd: stopy, plot, králíkárna, noc, sežraný králík, zabití, ráno, odznaky), `r20dig` (snímky pózy kopání). V headless `r20free` jednou zůstal mutant v úvodní pozici (hra stála) – nepodařilo se zopakovat, při selhání pustit znovu.
- v0.19.0: `r19` (13 bodů 4. kola: mapa, munice, koš, stav zbroje, tutoriál skok/přikrčení, nápověda nad zbraněmi, fullscreen, přesouvání, toulec, okno ložnice, box, váha).
- v0.18.0: `r18wild` (nová zvěř), `r18content` (udírna, štípání, haraburdí, pasti), `r18gear` (rafinace, zbroj, batohy, váhy), `r18ui` (hlad, čas, koš, krev, mířidla, 3D inventář, podlahy, broky), `r18ui2` (zima, čas v inventáři, stacky, dělení stacků).
- Paralelní práce (v0.18.0 osvědčené): fork v `isolation: worktree` na UI, hlavní vlákno na obsahu; fork servíruje build přes `python3 -m http.server 4174`, na konci merge do pracovní větve a plná regrese.
- Pozn.: `vite preview` na 4173 může držet jiné vlákno (zámek) – pak build servírovat `python3 -m http.server 4174` ve složce `dist`.
- Ladicí přístup v prohlížeči: `window.__game` (instance `Game`).
- Poslední plná regrese (v0.15.0, 24 scénářů) prošla. Známé flaky: `padtest` (občas neotevře mapu), `elders`, `gear2` při souběhu.
  Tipy z `gear2`: v dlouhých testech v Přežití držet jídlo/HP/hodiny přes `setInterval` (jinak postava vyhladoví nebo začne noc),
  zvěř zmrazit (`W.frozen`), před střelbou vyprázdnit šípy (sdílený limit), mířit přes override `gm.aimTarget` na střed zvířete.

## Architektura (src/)
- v0.20.0: díra `PROP_ZONES.hole` (layout), kopání v `nature.ts` (`startDig/updateDig/endDig`, `DIG_TIME` 10 s, póza `dig` v `player.ts`, lopata `place: 'dug'`), hromada haraburdí a `spawnScrap` smazané;
  skříň `gear.wardrobeLeft` (5/den, `refillLine`), recept `hayrope`; opravy `gear.renderRepairs/repairCost/repairables` (karta `repair` na ponku); sumky `GEAR.ammoKind` (`pouch`=pistole, `pouch762`, `pouchshell`, `bigammo*`), `ammoCap` = základ + zásobník × moduly daného druhu (bez `ammoKind` = všem).
  Režimy jen `story | free` (`modes.ts`), `arena.ts`/`survival.ts` smazané. Volné hraní: `game/raids.ts` (`Raids` uvnitř `Farm`: `morning(day)` hodí kostkou → `pending` + strana plotu, `repair('fence'|'hutch')`, `startNight` → `finale.spawnArenaMutant` + `noBrood`, ½ HP, `steer/onRaid/eat` přes `RaidHost.eatFrom`, `endNight` → `Farm.sleep(lines, during)`, `abort()` při omdlení, save `farm.raids`).
  `Farm.knockOut()` (= `combat.onPlayerDeath` ve farmě, i během nájezdu), `Farm.sleep(extra, during)`. Zvěř: `AGGRO` + stav `charge` ve `wildlife.ts` (jen `mode === 'free'`), `combat.hurt(..., any=true)` mimo souboj; HP pruh ve farmě vždy vidět. Odznaky `legacy` (aréna/přežití skryté), nové `raidkill`, `raidsafe`.
- v0.19.0: opotřebení – `Slot.dur` (0–1, chybí = nový) v `core/state.ts`, `gear.dur[slot]` pro oblečené kusy, `durable(id)` / `durMul()` v `gear.ts`
  (head/body/hands/legs s `armor`/`warm`), `gear.wearDown(dmg)` z `combat.hurt`, `applyStats()` škáluje armor/melee/crit, `vitals.insulation` teplo.
  Stav cestuje v `gear.change()` (inventář ↔ postava), `drop/dropAt` (zem), `openStore.move` (úložiště); `durBar/durTip` kreslí proužek.
  Munice: `inventory.cap = ammoCap − combat.loadedAmmo(id)` (náboje ve zbrani se počítají), `give()` nabije jen co se vejde, `LOADED` bez luku.
  Fullscreen `core/fullscreen.ts` (F, Keyboard Lock na Esc). Tutoriál: krok `tut.3b` (skok + přikrčení, `player.jumps`, `stats.crouched`).
  Úložiště: bez `storeMode`; klik = výběr → pickbar (Přesunout 1 / vše), gamepad A na jiné políčko = položit; `askQty` začíná na 1.
- v0.18.0: `data/armor.ts` = matice zbroje (`ARMOR`, `ARMOR_BY_ID`, legacy kusy cap/vest/gloves/furhat/hidecoat/furgloves/scalevest), rafinované materiály (`REFINED`), nové batohy/moduly (`CARRY_NEW`), `genStrings()` slučované do `STRINGS` (názvy se negenerují do `strings.ts`). Slot `legs` (Nohy) vs. `leg` (Stehno = stehenní brašna). Recepty zbroje se generují za `RECIPES` (karty `ar_<druh>`), na postavě generické modely v `player.setGear` (`AR()`), ikony `armorModel` v `itemModels.ts`.
  Váhy: `ITEM_WEIGHT` / `itemWeight()` v `data/items.ts`, `gear.load()` + `gear.weight()` → `speedMul()` (max 35 %). Nová zvěř v `wildlife.ts` (`KINDS.hours`, `trap:false`, `FLOCK`, stavy land/swim/home/den/emerge, nora `sett`, `carcassNear`, `Interactable.prio`). Udírna `game/smokehouse.ts` (`gear.smokehouse`, stanice `smoke`). Pasti se kazí (`TRAP_BROKEN`, recepty `fix_*` s `onlyWith`).
  `Game.timeStopped()` = pauza, telefon, inventář, `openStore`. Výzkum: `vitals.noHunger` + `noCold`. `Garden.surfaceY/placeOn` = výška podlah. `ui/dollView.ts` = 3D postava v inventáři, `ui/qtyDialog.ts` = dialog počtu kusů.
- Telefon (v0.17.0, Android na výšku): `Hud.openPhone(app, temp?, closable)` = okno `phone` (`.phone-win`), vestavěné aplikace map/msgs/ach/help/system
  (system = pauza; `openWindow('pause')` → `openPhone('system')` + `phonePause`, zavření telefonu = `onResume`), moduly přidávají do `hud.phoneApps`
  (`gear`: cook/craft, `research`: log = deník, `rabbitInfo.ts`: rabbits, `farm`: market/farmbook; `PhoneApp.color`). `phoneGo(app)` + `phoneStack`
  = Android zpět (`phoneBack()`; prázdný zásobník = zavřít), ○ maže historii, ▢ nedávné. `phoneTemp` = jednorázová aplikace (výběr plemene).
  Hovory: `dialog.onLine` (do `hud.messages` = Zprávy, hovor profesora zavře telefon), `onCallEnd` (toast). Tutoriál čeká, až je telefon zavřený.
  Widget úkolu na ploše = `hud.objText`. Esc / pad B = zpět, M mapa (pad View i v UI), P plocha, J deník.
- Loot (v0.17.0): `gear.openStore(inv, {title, name, acts, onEmpty, takeOnly})` = obecné dvoustranné okno (komoda/regál/lednice přes `openStorage`).
  Zvěř: `wildlife.makeLoot(a)` (KINDS.drops + `extra` šance + `gear.lootBonus()` talisman + šípy 50 %) → `a.loot`, `process()` otevře okno, prázdné = mršina pryč.
  Ryby: `gear.gutFish` → `piles` (vykuchaná ryba na zemi s lootem, save `gear.piles`). Jen nůž (`wildlife.BLADES = ['knife']`).
  `gear.clearGround()` (z `refillLine()` = nový den): drops, piles, mršiny pryč. Koš v inventáři (`binAsk`). Hromada haraburdí `buildJunkHeap` (`junkLeft` 3/den).
- Recepty (v0.17.0): `RECIPES` se skupinami → karty (`recTab`), `NEED_ANY` zástupné suroviny (leather, shaft, tip, anyfish, game) – `needHave/needTake`.
  Šípy: `ammoCap` = 5 + 20 za každý toulec daného druhu (`GEAR.quiver`, `QUIVER_OF`), `Inventory.group` vypnuté, opasek max 2 toulce, `wearOnBack()`
  (toulec ve slotu back), `gear.wear(id)`. Pasti: `game/traps.ts` (`traps.place/lure/spring`, save `d.traps`), zvěř v `wildlife.step` jde k pasti (`a.lure`).
  Skrýš: `garden.secretShells` (smrčky `buildSpruces`), sebrání v `nature.update` (výskok), `gear.found.magnum`, `combat.magnumIn` (1,7×).
- Míření / dalekohled (v0.17.0, `game/aim.ts`): pravé tl. přepíná mířidla, pad LT drží; B / d-pad vlevo dalekohled. Obloha `game/sky.ts` (`env.dark`).
- Odznaky: `achievements.setOwner(name)` – klíč `rh.achievements@<jméno>` (v0.16.1).
- Ryby (v0.16.0): `FISH_PARTS` v `data/items.ts`, `gear.salvageOf/salvage` = rozebrání (½ receptu nahoru). Úložiště: `place()`, `storeMode`, `storeDrag`.
- Luk: `combat.drawCancelled` (Q / Space / pad B = povolit), `player.drawingBow` blokuje skok. Zvěř: `LIE` = poloha mrtvoly.
- `main.ts` – úvodní menu (`ui/menu.ts`, výběr režimu) → `new Game(el, ui, name, mode)`, `game.load()` při „Pokračovat“, `game.start()`.
- `game/modes.ts` – `GameMode`, karty režimů (`ready` = hratelný), `saveKey(mode)` (příběh dál `rh.save.v1`, ostatní `rh.save.<mode>.v1`),
  `MODE_KEY` = naposledy zvolený režim. `Game.hasSave(mode)/clearSave(mode)`, `game.mode`, `game.toMainMenu()` (pauza → 🏠 Hlavní menu = reload).
- (`game/arena.ts` smazán v v0.20.0; `finale.spawnArenaMutant/arenaBreed/startFight/clearFight` dál slouží nájezdům.)
- `game/farm.ts` – Volné hraní (farma): `begin()` (`hideStoryPickups(true)` = kladivo zůstává, `research.restore({built:true…})` = králíkárna stojí,
  `finale.placeTable()`, fáze `choose` → okno startovního plemene → `raise`), `boxes[6]` (`FarmRabbit`: jednotlivec nebo skupina mladých `sex:'mix'`,
  `preg`, `litter`, `sire`), `advance()` = noc = `PERIOD` 14 dní (růst `weightAt` = křivka studie → dospělá hmotnost, březost 31 d, vrh `FARM[b].litter`,
  odstav `WEAN` 30 d), okno králíkárny `openPanel('boxes'|'shop'|'book')` (J = kniha chovu), porážkový stůl `process()`, spánek `sleep()`,
  save `d.farm`. Krmení v „dávkách“ (1 kus krmiva × `FEEDS.equiv`), potřeba `need()`. Odhady pro farmu (dospělá hmotnost, vrh, cena) v `FARM`.
  Výzkum na ni reaguje: boxy výzkumu jen s `raising`, `research.spawnSessionFood()` veřejné, `FEED_SPOTS` export, seno z balíků i na farmě.
- (`game/survival.ts` smazán v v0.20.0 – noční nájezd žije v `game/raids.ts`, viz výše; `Colliders.resolve(..., limit=false)` pro mutanty mimo plot.)
- `game/pathing.ts` – obcházení budov přes rohy (`route`, `BLOCKS` = dům vč. žebříku přes `growBlock`, kůlna, stodola, skleník) pro mutanty v Přežití i zvěř.
- Přikrčení (v0.14.1): `player.crouched` (Ctrl/C přepíná, gamepad RS = akce `Crouch`, mezerník postaví), rychlost ×0,45, bez sprintu, póza aditivně v `applyAct`.
  Zvěř (`wildlife.ts`): dosah všimnutí ×0,3 při přikrčení, `alert` 1,6 s (zvedne hlavu) před útěkem, tichý zásah ×2, `stuckT` → `unstick()`, klouže po zdi domu.
  Pozn.: Ctrl+W prohlížeč zablokovat nedovolí (zavře záložku) – proto alternativa C.
- Lopata (v0.14.1): `Boss.squash()` vždy přepne do `stunned` a zruší speciál; ze `stunned` odejde až po `squashT <= 0`. Zplacatělá zvěř se nehýbe.
- Výbava (v0.15.0): `GEAR[id]` má `weight`, `mounts` (batohy/opasky), `slot: 'mod'` = modul na úchyt; `gear.mods = { back, belt }`, `gear.change()` mění výbavu atomicky
  (vše se musí vejít), `attachMod/detachMod`, `weight()/speedMul()` (1,5 %/kg, max −30 %, Vitals násobí rychlost), `ammoCap` (sumky, toulce, pás),
  `Inventory.group` = šípy sdílí limit (10 + 20/toulec + 10 pás). Batohy: sack 4/1, bag 6/2, framepack 8/3 (místa/úchyty); opasky ropebelt 2, leatherbelt 3,
  bandolier 4 úchyty; moduly clothpocket +1, pocket +2, bigpouch +4, pouch (munice), quiver (+20 šípů); slot `leg`: legbag +2, deerlegbag +3.
  Materiál receptů podle četnosti zvěře (zajíc nejčastější → levné moduly). Dýmák a prut jsou předměty (`gear.has('rod'|'smoker')`), migrace starých savů v `gear.restore`.
  Inventář: sloupec postavy s panelem úchytů (`data-mnt`), hlavička s váhou. Na postavě kreslí `player.setGear` (`moduleMesh`).
  Luk: `combat.arrowType/nocked`, `drawT` (natahování, plný `DRAW_FULL` 1,1 s, násobek 0,45–1,2), ukazatel nátahu pod zaměřovačem, R / pad X = `cycleArrows`,
  `ARROW_VS` (arrow 0,85/0,85, arrowhunt 0,5/1,4, arrowwar 1,6/1,2 – mutanti/zvěř), `wildlife.hit(..., arrow)` → útočný šíp = `spoiled` = poloviční kořist.
  Aréna dává opasek leatherbelt/bandolier se sumkami (+ toulec u luku).
- `game/game.ts` – scéna, smyčka `frame()`, interaktivní místa (`interactables`, `nearestInteractable`), ukládání (`save/load`, klíč `rh.save.v1`),
  mapa/markery, `setTimeOfDay` (override pro finále), `nextMorning(session)`.
- `game/research.ts` + `raising.ts` – příběh: stavba králíkárny, výběr plemene, výkrm po obdobích, deník, spánek. `setCycles()` = počet období.
- `game/finale.ts` – porážkový stůl, rozbor, večer, noc, mutace, souboj (spawn, dělení potomstva `burst`, `summonKits`, vítězství),
  `preview(breed, x, z, tier)` = plně zmutovaný mutant libovolného plemene mimo souboj (základ pro Arénu).
- `game/boss.ts` – AI mutanta (stavový automat), `hpFor(breed, boost, tier)`, speciální útoky podle plemene (`special()`), `squash()`.
- `game/mutations.ts` – vzhled mutanta podle plemene (`decorateMutant`).
- `game/combat.ts` – zbraně, střelba/melee, zásahy, HUD HP/boss bar, efekty (`fx`, `marker`, `beam`, `lob`, `breath`, `shockwave`, `telegraph`), trezor/šuplík/bedna, munice.
- `game/weapons.ts` – definice zbraní, `WEAPON_SPOTS`, `AMMO_SPOTS`, `LOADED` (náboje ve zbrani při nálezu).
- `game/gear.ts` – vybavení (sloty head/body/hands/back/charm/belt), recepty (ponk + kuchyň), úložiště (komoda, regál, lednice), limity munice `ammoCap`.
- `game/environment.ts` – hodiny (6–20 h za 7 min), slunce, počasí, srážky, blesky, sníh, teplota, panel pod minimapou.
- `game/vitals.ts` – sytost, teplo, mokré oblečení, lednice (svačina), efekty a regenerace. `floor` = minimum HP z hladu/zimy (příběh 20).
- `game/wildlife.ts` – zajíc/liška/bažant/srna, spawn, útěk, lov, zpracování, markery.
- `game/achievements.ts` – úspěchy (localStorage `rh.achievements`), okno v pauze.
- `game/nature.ts` – zahrada (byliny, bobule, úly, kompost/žížaly, jablka, seno, štípání, lavička, rybaření přes `fishing.ts`).
- `game/max.ts` + `entities/dog.ts` – pes Max. `game/roof.ts` – žebřík a střecha.
- `data/breeds.ts` – 9 plemen (hyla, nzw, cal, bo, mb, cs, bf, vb, ca) vč. `boss` (hp, rychlost, poškození, popis útoku, dělení `mid/splitting/small`).
- `data/items.ts` + `data/strings.ts` – předměty (`HEALS`, `FOOD`), texty CZ/EN. `world/itemModels.ts` – 3D modely předmětů (i ikony).
- `entities/player.ts` – postava, animace, oblečení na těle (`setGear`), `speedMul`.
- `ui/hud.ts` (okna, minimapa, pauza), `ui/map.ts` (`MARKER_KINDS`), `ui/padnav.ts` (ovládání UI gamepadem).

Pravidla, která se osvědčila: pózy smí měnit jen transformace, které se každý snímek resetují; vše nové musí jít ovládat i gamepadem;
UI texty vždy přes `L('cz', 'en')`; každá nová věc v uloženém stavu musí mít zpětnou kompatibilitu se staršími savy.

## Herní režimy – historie (od v0.20.0 jen Výzkum + Volné hraní; Aréna zrušená, Přežití sloučené do Volného hraní)
Zkouškové bylo zrušeno. Pořadí: **Aréna → Volné hraní → Přežití** (všechny tři hotové, v0.14.0). Společný základ (hotový od v0.12.0 – pro nový režim stačí
v `modes.ts` přepnout `ready: true`, v `Game` větvit podle `this.mode` jako u `arena`):
výběr režimu v úvodním menu (`ui/menu.ts` → `main.ts`), `Game.mode: 'story' | 'arena' | 'free' | 'survival'`, ukládání podle režimu
(samostatný klíč savu pro každý režim), Výzkum zůstává výchozí a beze změny.

### 1) Aréna mutantů – HOTOVO (v0.12.0, v0.12.1 = ikona měsíce v noci + azurový kurzor gamepadu)
- Výběr plemene mutanta (9 plemen; odemčené = poražené v příběhu – `achievements.extra.breeds`; zvážit odemknout vše pro testery), výběr výbavy/zbraní.
- Boj hned (noc nebo večer, zahrada jako aréna), stejná AI, speciální útoky a dělení potomstva jako v příběhu (`finale.preview` / `makeEnemy`, `burst`).
- Měření času a přijatého poškození, tabulka nejlepších časů (localStorage), opakování / jiný mutant / zpět do menu.
- Bez hladu/zimy (nebo `vitals` vypnuté), bez zvěře.

### 2) Volné hraní (farma) – HOTOVO (v0.13.0)
- Bez termínu, bez vedoucího a mutanta; libovolná plemena, víc králíků, množení (vrhy – albín má největší vrhy), krmení, prodej / zpracování.
- Zahrada, skleník, sad, úly, rybaření, lov, vaření, úspěchy; hlad a zima zapnuté, ale nesmrtící (`vitals.floor`).
- Čas a počasí běží, den končí spánkem v posteli.
- Postřehy k implementaci (z Arény):
  - Vzor napojení: `src/game/arena.ts` – režim má vlastní třídu, `Game` ji vytvoří v konstruktoru podle `mode`, `start()` volá
    její `begin()` místo tutoriálu, `refreshObjective()`/`frame()` se na ni ptají první, `hideStoryPickups()` uklidí materiál na králíkárnu.
  - Výkrm je provázaný s příběhem: `Research` (králíkárna, sloty, krmení, deník, telefonáty vedoucího) a `Raising` (`setCycles`, období)
    řídí `state.phase` (`collect → build → choose → raise → slaughter …`). Pro farmu buď začít rovnou ve fázi `raise` s postavenou
    králíkárnou a vypnutými hovory/termínem (`finale.begin` se nesmí spustit – `checkPhaseEnd` je v Aréně vypnuté přes `if (!this.arena)`),
    nebo napsat jednodušší vlastní chov nad `entities/rabbits.ts` + `world/hutch.ts`. Rozhodnout po přečtení `research.ts`/`raising.ts`.
  - Uložení: `Game.save()/load()` už píše do `saveKey(this.mode)`; nový stav režimu přidat do objektu savu (se zpětnou kompatibilitou).
  - Kvůli termínu (23. 12.) raději jednodušší, ale dotažená verze – a nechat čas na Přežití a rezervu.

Postřehy pro Přežití z farmy: farma ukazuje, jak režim převezme králíkárnu bez `Raising` (vlastní interaktivní místa na stejných pozicích,
výzkumné jsou vypnuté, když `research.raising` chybí) a jak udělat vlastní spánek (`g.nextMorning`, `gear.refillLine`, `nature.newDay`,
`research.spawnSessionFood`). Pro Přežití jde použít `Farm`-podobné boxy jako „životy“ a `finale.spawnArenaMutant` z Arény na noc.

### 3) Přežití – HOTOVO (v0.14.0) – podrobnosti v `docs/roadmap.md` a u `game/survival.ts` výše
- První noc mutant uteče; každou další noc se vrací silnější (případně jiné plemeno), den = příprava (lov, rybaření, vaření, výroba, opravy plotu a králíkárny).
- Králíci v boxech jsou „životy“; hlad a zima smrtící (`vitals.floor = 0`), vzácná munice (občasné dávky), skóre = přežité noci (žebříček v localStorage).

## Odložené drobnosti
Uživatel má další připomínky (pošle v novém vlákně) – zpracovat jako běžný číslovaný seznam.

Rozhodnutí v0.20.0: opravy zbroje na ponku za ½ receptu; sumky samostatně po zbraních; Aréna zrušená; Přežití sloučené do Volného hraní
(nájezdy z lesa místo mutace králíků v boxech – uživatel vybral variantu A); omdlení = ráno v posteli −20 % peněz; díra jen šrot, bez limitu;
provaz se vyrábí ze sena (balík dává jen seno); skříň 5 hadrů denně.
Stále otevřené (z v0.19.0, bez odpovědi): fullscreen přes Keyboard Lock (Esc zůstává hře) – návrh; text „Vyčistit box“.

## Historie posledních verzí
- v0.20.0 (25. 12.): 5. kolo – díra se šrotem, provaz ze sena, skříň s hadry, opravy, sumky po zbraních; Aréna pryč, Volné hraní = farma + Přežití (útočná zvěř, noční nájezdy, omdlení).
- v0.19.0 (25. 12.): 4. kolo z Výzkumu (13 bodů) – viz `docs/roadmap.md`.
- v0.18.0 (24. 12.): 3. kolo z Výzkumu (19 bodů + doplňky) – viz `docs/roadmap.md`.
- v0.18.1–0.18.2 (24. 12.): balanc zvěře – divočák váha 10, šero do 9:30 / od 16:30; jelen váha 7, šero do 9:00 / od 17:00 (za šera ~5–7 % příchodů každý).
- v0.17.0 (23. 12.): 23 připomínek z Výzkumu – Android telefon (zpět, zprávy, nastavení = pauza, deník, Králíci, odznaky), loot okna, jen nůž,
  pasti, toulce po druzích, karty craftingu + suroviny z víc zvířat, talisman, haraburdí, koš, míření s mířidly, dalekohled, měsíc a hvězdy,
  skrytý Magnum, minihra zpracování králíka. v0.16.1: odznaky podle jména hráče.
- v0.16.0 (22. 12.): 20 připomínek z Výzkumu – telefon (mapa, kuchařka, dílna, výběr plemene, trh/kniha na farmě), bez hodin, den 14 min,
  ryby jako zvěř + rybí recepty, rozebírání výbavy, přeskládání úložišť, pevné okno inventáře, povolení tětivy, šípy zpět, oprava mrtvol a podlahy.
- v0.14.0 Přežití · v0.14.1 lopata zmrazí mutanta, přikrčení, obcházení budov zvěří · v0.15.0 modulární batohy/opasky/moduly, stehenní brašna,
  váha zpomaluje, dýmák a prut jako předměty, toulec jako modul, natahování luku + 3 druhy šípů. `zadani.txt` odstraněn z repa (v `.gitignore`, zůstává lokálně;
  ve starší historii gitu je – přepis historie uživatel nechtěl).

## Další práce
Fáze 5 – rezerva (22.–23. 12., termín 23. 12.): opravy z hraní, balanc (Přežití: rychlost hryzání `GNAW`, délka noci, balíčky munice;
váhy výbavy; síla šípů a nátahu), kontrola ovladače, odložené připomínky uživatele. Velké nové funkce už jen po dohodě – priorita je stabilita.

## Prompt pro nové vlákno
> Pokračujeme na hře Rabbit Hole (/home/svarcm/AI/RabbitHole). Přečti si `docs/handover.md` a `docs/roadmap.md`.
> Úkol tohoto vlákna: připomínky z hraní (pošlu číslovaný seznam) / rezerva a balanc.
> Postup jako dosud: implementace → testy scénáři + screenshoty → verze → commit + push → ověření deploye → report česky.
