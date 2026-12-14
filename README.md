# Empire

Et lett og mobilvennlig strategispill: voks, forsk og erobre.

## Kjernen
- Du vokser deg sterk og erobrer fienden.
- Du velger selv hvor mye av inntekten som går til **militær** og hvor mye til **teknologi**.
- Større område gir mer ressurser (byer gir mest).
- Nye soldater mønstres i hovedstaden og må marsjere ut til fronten.
- Kamper om en rute tar tid, og begge sider kan sende forsterkninger mens den pågår.
- Forsvareren har alltid fordel, så angriperen taper flere soldater.
- Angrep over vann krever skip (⛵ Jern og skip) og koster ekstremt mye: over halvparten går tapt, og landgangen er svak.
- Du starter med 🏹 pil og bue og låser opp Bronse, Jern og skip, Krutt, Industri og Moderne.
- **Teknologispredning:** når noen har oppdaget et nivå, blir det billigere for andre å ta igjen. Ligger du mer enn to nivåer bak lederen, får du ingen rabatt.

## Slik spiller du
- Trykk på en av dine ruter, så på målet. Eller dra fra rute til rute.
- Når du drar, viser spillet om angrepet vinner eller er for svakt.
- «Send: alle / halvparten» velger hvor mange som sendes.
- Du vinner når alle fiender er utslettet, eller når du eier 75 % av landet.

## Kjøre lokalt
Ingen byggesteg. Start en enkel webserver i mappen, for eksempel:

```
python3 -m http.server 8000
```

og åpne http://localhost:8000.

## Netlify
`netlify.toml` publiserer rotmappen direkte. Koble repoet til Netlify ("Add new site" → "Import from Git"), velg `main`, og la byggkommandoen stå tom.

## Struktur
- `js/config.js` – alle tall for balansering (teknologinivåer, terreng, kamp, sjø)
- `js/map.js` – generering av sekskantkart
- `js/game.js` – økonomi, teknologi, hærer og kamp
- `js/ai.js` – fiende-AI
- `js/render.js` – tegning på canvas
- `js/main.js` – input, HUD og spill-løkke
