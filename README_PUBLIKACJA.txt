========================================================
LISEK I ZACZAROWANA POLANA — KRONIKI (PACZKA PWA v5.3.1)
========================================================

JAK OPUBLIKOWAĆ GRĘ (NAJSZYBSZY SPOSÓB — 15 SEKUND):
1. Rozpakuj to archiwum ZIP na komputerze.
2. Wejdź na https://app.netlify.com/drop (darmowe) i przeciągnij
   cały rozpakowany folder w okno przeglądarki.
   (Alternatywnie: wrzuć zawartość do repozytorium na GitHub Pages
    lub Cloudflare Pages — gra działa zarówno w katalogu głównym,
    jak i w podfolderze!).
3. Otwórz otrzymany link https://... na telefonie:
   - Android (Chrome): kliknij przycisk „📲 Zainstaluj” w grze
     lub menu przeglądarki -> „Zainstaluj aplikację”.
   - iPhone (Safari): kliknij ikonę Udostępnij -> „Do ekranu początkowego”.
4. Gotowe! Gra ma ikonkę Liska na pulpicie, działa na pełnym ekranie
   i w 100% OFFLINE (bez internetu).

JAK WYSYŁAĆ AKTUALIZACJE BEZ ODINSTALOWYWANIA APKI:
1. Zmień pliki gry i podbij numer wersji APP_VERSION w sw.js
   (oraz w index.html, np. z '5.3.1' na '1.2.1').
2. Wgraj zaktualizowany folder w to samo miejsce na hostingu.
3. Gdy gracz otworzy grę mając internet, telefon sam pobierze nową
   wersję w tle i pokaże pasek „✨ Dostępna nowa wersja gry! [Zaktualizuj teraz]”.
   Cały zapis gracza (Gwiezdny Pył, Liski, Kapliczka, Osiągnięcia)
   zostanie zachowany!
