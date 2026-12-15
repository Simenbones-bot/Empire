# Empire

Et lett og mobilvennlig strategispill: voks, forsk og erobre.

## Felttog og fri kamp
- **Felttog:** 15 nivåer med ulike kart og oppdrag. Hvert nivå starter med et oppdragskort, har et fast kart og gir 1–3 stjerner. Nye nivåer låses opp når du vinner. Nivåene ligger i `js/levels.js` og er valgt ut med simuleringer, så vanskeligheten øker jevnt.
  - **Kartformer** (`SHAPES` i `js/map.js`): kontinent, 🏔️ fjellkjede med to pass, 🌉 landbro (smalt eid), ⛵ øy over sundet (fienden på en øy, som Taiwan eller England), 🏝️ øygruppe og 🌊 innhav (land i ring rundt et hav).
  - **Oppdrag:** vanlig erobring, ⏳ «Hold ut!» (overlev mot overmakt, stjerner etter hvor mye land du har igjen) og ⚡ «Lynkrig» (sterk start, men tidsfrist).
  - På øykart må du eie 85 % av landet for at fiendene skal overgi seg, så du må faktisk over havet.
- **📅 Dagens slag:** ett nytt kart hver dag, likt for alle (frø, kartform og «dagens vri» kommer fra datoen: vanlig, bronsealder, krigskasse, lynkrig eller sterke fiender). Gir stjerner og en rekke 🔥 av dager på rad. Oppsettet ligger i `dailySetup` i `js/levels.js`.
- **Fri kamp:** tilfeldig kart (oftest kontinent, av og til innhav, landbro eller fjellkjede) mot tre fiender på Lett, Normal eller Vanskelig.
- **Pause** (⏸) gir en meny med lyd, start på nytt og «Til menyen» (partiet lagres).

## Kjernen
- **Mål:** ta fiendenes hovedsteder. Tar du en hovedstad, underkaster hele riket seg deg (basene skifter side med halve garnisonen). Tar en fiende en annen fiendes hovedstad, gjør provinsene opprør og blir frie, så ingen AI vokser seg uslåelig. Faller din hovedstad, har du tapt. Hovedstaden beholder alltid en vakt (minst 10, eller en del av hele hæren), og en beleiret hovedstad får inn færre nye soldater.
- **Mål-merker:** når du velger en base, får alle mål et merke: grønn ✓ betyr at angrepet vinner, rød ✗ 30 betyr at du trenger 30 soldater.
- **Trusselvarsel:** fiendtlige hærer på vei mot dine baser vises med rød stiplet rute og ⚠ på målet. Trykk på basen og velg «Hent» for å samle forsvarere fra nabobasene.
- **Samlet angrep:** trykk på en fiendtlig base og velg «Alle naboer» for å angripe fra alle dine baser som grenser til den. Trykk på en egen base for «⇄ Flytt», «🛡️ Hent», «⚑ Samle» og «👥 Alle / ½».
- **Lagring:** partiet lagres automatisk i nettleseren, og menyen viser «Fortsett».
- Du vokser deg sterk og erobrer fienden.
- Du velger selv hvor mye av inntekten som går til **militær** og hvor mye til **teknologi**.
- Kartet er delt i **provinser**. Hver provins har én **base** (🏘️ by eller 🏯 borg). Tar du basen, får du hele provinsen.
- Soldater står bare i baser eller marsjerer langs veiene mellom dem. Hærer som møtes på veien, kjemper et feltslag.
- **Terreng** teller: 🌾 sletter gir mest inntekt men dårlig forsvar, 🌲 skog og ⛰️ høyland ligger midt imellom, 🏔️ fjell gir lite, men en borg i fjellet holdes med få soldater. Infokortet viser forsvar (×) og inntekt for hver base.
- Større område gir mer ressurser, og hver base gir **forsyning**: plass til flere soldater (⚔️ 45/104 i toppen).
- Fra 💥 Krutt river kanonene murene: borger og fjell beskytter mindre jo høyere teknologi angriperen har.
- Fiendene har ulike personligheter (🗡️ krigersk, 📜 lærd, 🛡️ forsiktig), blir dristigere utover i spillet og går gjerne sammen mot den som leder.
- **Epoker:** byene, borgene, veiene og grensesnittet skifter utseende med teknologinivået. Hvert rike vises i sin egen epoke: hytter og palisade, langhus og tømmerfort, steinborg, stjernefort med kanoner, teglstein og fabrikker, og glasstårn og bunkere. Veiene går fra grusvei via brostein og jernbane til asfalt.
- Teknologi er et kappløp: spredningsrabatten er liten (12–24 %), og toppen av skjermen sier hvor langt bak eller foran du ligger.
- Seier gir 1–3 stjerner etter hvor fort du vant, og poengene gir rang fra Høvding til Legende.
- Nye soldater mønstres i hovedstaden. Sett et ⚑ **samlingspunkt**, så marsjerer de dit av seg selv.
- Beleiringer tar tid, og begge sider kan sende forsterkninger mens de pågår.
- Forsvareren har alltid fordel, så angriperen taper flere soldater.
- Angrep over vann krever skip (⛵ Jern og skip) og koster ekstremt mye: over halvparten går tapt, og landgangen er svak.
- Du starter med 🏹 pil og bue og låser opp Bronse, Jern og skip, Krutt, Industri og Moderne.
- **Teknologispredning:** når noen har oppdaget et nivå, blir det billigere for andre å ta igjen. Ligger du mer enn to nivåer bak lederen, får du ingen rabatt.

## Økonomi og handel
- **Handelsruter:** byer (og hovedsteder) som er naboer langs en vei, handler med hverandre. Karavaner går fram og tilbake og gir gull 🪙 til begge ender. Hovedstaden gir litt skatt av seg selv.
- **Plyndring:** en fiendtlig hær på veien stenger ruta og stjeler en karavanelast. Tar du en by, plyndrer du en del av eierens gull. En beleiret by handler ikke.
- **Gull brukes på** ⚖️ marked (to nivåer: mer inntekt i provinsen og mer handel) og ⚔️ leiesoldater (10 soldater med en gang, også over forsyningstaket).
- **Handelsavtaler:** trykk på en fremmed base og velg «🤝 Handel». Svaret avhenger av personligheten og styrkeforholdet. Med avtale handler byene langs grensen (mer enn hjemme), og de angriper deg ikke. Du må bryte avtalen (to trykk) før du kan angripe dem, og AI-en bryter den når den føler seg sterk nok.
- **Budsjettet:** glidebryteren deler inntekten i et militær- og et forskningsbudsjett. Militærbudsjettet lønner hele hæren først (`CONFIG.upkeep` per soldat, ganget med `upkeep` for teknologinivået), og bare det som blir igjen, blir nye soldater. Strekker ikke lønna til, slutter ubetalte soldater (`desertRate`). Maks hær = det budsjettet klarer å lønne, eller forsyningen fra basene om den er lavere. Bedre teknologi gir sterkere, men dyrere soldater, så forskning koster hærstørrelse.
- Tallene ligger i `TRADE` i `js/config.js`. AI-ene bruker gull på marked og nødhjelp med leiesoldater; krigerske riker bruker leiesoldater til angrep bare på Vanskelig.

## Slik spiller du
- **Oversikten:** topplinja viser land, hær (med maks) og gull, med en kort forklaring under hvert tall. Trykk på et tall for å få det forklart. Nederst viser **styrkelinja** alltid alle riker: hver farge får plass etter styrke (soldater × teknologi), og motstanderne viser hvor sterke de er mot deg (1,5× = halvannen gang din styrke). Den blinker når en motstander er mye sterkere. Trykk på den for en full sammenligning.
- Trykk hvor som helst i en av dine provinser, så på målet. Eller dra fra provins til provins.
- Når du drar, viser spillet om angrepet vinner (og omtrent hvor mange som overlever), eller hvor mange som trengs.
- Trykk på en fiendtlig eller nøytral base for å se hva den er verdt og hvor sterk den er.
- **Flytte soldater hjemme:** trykk på en egen base, så «⇄ Flytt», og så på basen de skal til (blått merke). Et trykk et annet sted avbryter, så det blir aldri et angrep ved et uhell.
- **Snu en hær:** trykk på en av dine hærer på marsj og velg «↩ Snu». Den går tilbake til den siste egne basen den passerte.
- «👥 Alle / ½» på infokortet velger hvor mange som sendes.
- Du vinner når alle fiendenes hovedsteder er dine, eller når du eier 65 % av landet.

## Kjøre lokalt
Ingen byggesteg. Start en enkel webserver i mappen, for eksempel:

```
python3 -m http.server 8000
```

og åpne http://localhost:8000.

## Netlify
`netlify.toml` publiserer rotmappen direkte. Koble repoet til Netlify ("Add new site" → "Import from Git"), velg `main`, og la byggkommandoen stå tom.

## Struktur
- `js/config.js` – alle tall for balansering (teknologinivåer, terreng, kamp, sjø, vanskelighetsgrader)
- `js/levels.js` – nivåene i felttoget
- `js/map.js` – generering av sekskantkart, terreng, baser, provinser og veier
- `js/game.js` – økonomi, teknologi, hærer og kamp
- `js/ai.js` – fiende-AI
- `js/render.js` – tegning på canvas
- `js/era.js` – bygninger og veier for hver epoke
- `js/main.js` – input, HUD, veiledning, rang og spill-løkke
- `js/sfx.js` – lydeffekter (WebAudio) og vibrasjon
