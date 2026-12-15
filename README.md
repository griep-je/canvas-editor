<img src="assets/icon.svg" width="64" height="64" alt="">

# Canvas — visuele webeditor

Een lokale, browsergebaseerde editor om webpagina's visueel op te bouwen én bestaande projectbestanden te bewerken. Canvas gebruikt HTML, CSS en JavaScript en werkt op macOS en Windows.

## Starten

Je kunt `index.html` direct in een browser openen. Voor maptoegang en direct opslaan in Chrome of Edge start je een eenvoudige lokale webserver vanuit deze map:

```bash
python3 -m http.server 8000
```

Open daarna <http://localhost:8000>. Op Windows kun je ook `py -m http.server 8000` gebruiken.

## Visuele editor

- Onderdelen vanuit het linkerpaneel toevoegen of naar de pagina slepen
- Elementen verslepen, selecteren, aanpassen en verwijderen
- Inhoud, kleuren, tekstgrootte, ruimte, afronding, uitlijning, breedte en CSS-klasse instellen
- Desktop-, tablet- en mobiele weergave kiezen
- Ongedaan maken en opnieuw uitvoeren
- Ontwerp automatisch lokaal bewaren in de browser
- Een zelfstandige HTML-pagina downloaden of de HTML-code kopiëren
- Een overzicht van de paginaonderdelen exporteren als Obsidian Canvas-bestand (`.canvas`)

## Code-editor

Schakel bovenin naar **Code** en open een projectmap of losse bestanden. Je kunt onder andere JSX/TSX, JavaScript/TypeScript, Vue, Svelte, Astro, HTML, CSS en JSON aanpassen. Typen bewaart een lokale conceptkopie in IndexedDB.

Klik op **Opslaan** om een bestand terug te schrijven naar een geopende map wanneer de browser dat ondersteunt; anders wordt het bestand gedownload. **Alles opslaan** schrijft het hele project terug naar die map of downloadt een ZIP. De Code-modus bewerkt React- en andere frameworkbronbestanden als tekst. Het uitvoeren van frameworkcode vraagt om de eigen build- of dev-server van dat project.

## Desktop-app (Electron)

De Electron-omhulling geeft dezelfde editor native projectmapkeuze en direct opslaan op macOS, Windows en Linux.

```bash
npm install
npm start
```

Bouw op het gewenste besturingssysteem een installer met `npm run dist:mac`, `npm run dist:win` of `npm run dist:linux`.

Je ontwerp en geopende bronbestanden worden lokaal bewaard. Google Fonts in de editorinterface laden alleen wanneer internet beschikbaar is; geëxporteerde HTML gebruikt systeemfonts.

## Bestanden

- `index.html` — editorinterface
- `styles.css` — editor- en canvasstijlen
- `app.js` — drag-and-drop, eigenschappen, opslag en export
