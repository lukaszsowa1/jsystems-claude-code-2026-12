Purpose: internal proof-of-concept rules for complaint cases; not legal advice.
Dates and day counts are computed by the system; never compute them yourself.

# Complaints policy

All customers are consumers (B2B is out of scope). Cite rule IDs (C1–C6) and known-issue IDs in justifications.

## Definitions

- **User-caused mechanical damage**: damage resulting from the user's handling, such as drops, impacts, liquid, diving beyond the product's rating, or misuse (for example opening the Nexon X13 Air lid by the corner).
- **Known issue**: a defect described in a product card. Products without a product card have no known-issue data; known-issue rules are not applicable for them.

## Rules

### C1 — Warranty 24 months (PL: Gwarancja 24 miesiące)
Warranty is 24 months from purchase (consumer).

### C2 — User-caused damage (PL: Uszkodzenie z winy użytkownika nie podlega gwarancji)
Mechanical damage caused by the user is not covered by warranty. Where the product card mentions paid repair, it is offered.

### C3 — Qualifying known issue (PL: Znana wada kwalifikująca się do naprawy lub wymiany)
A complaint matching a **qualifying** known issue from the product card, within warranty and within the issue's date condition, qualifies for repair or replacement as the card states.

### C4 — Not-qualifying known issue (PL: Znany problem niekwalifikujący się do reklamacji)
A complaint matching a **not-qualifying** known issue is rejected with the card's explanation (for example firmware update, within ISO norm).

### C5 — Damaged in transport (PL: Uszkodzenie w transporcie)
"Damaged in transport" reported within 14 days of purchase is accepted (seller responsibility). Later reports go to human review.

### C6 — Defect that is not a known issue (PL: Wada niebędąca znanym problemem)
A complaint within warranty with a defect that is not a known issue and not user damage is accepted for repair when the photo or description supports it. Otherwise more information is requested or the case goes to human review.

## Known issues from product cards

Columns: issueId, product (ID), classification, remedy, date condition (purchase date), card quote (verbatim from the product card, Polish).

| issueId | Product (ID) | Classification | Remedy | Date condition | Card quote |
|---|---|---|---|---|---|
| nexon-x15-battery | Nexon X15 (1) | qualifying | battery or device replacement | purchased on or after 2025-10-01 (batches 2025-Q4 and 2026) | Znany problem: w partiach produkcyjnych 2025-Q4 i 2026 przyspieszona degradacja ogniwa baterii - objawy: spadek do <60% pojemnosci w 6 miesiecy, nagle wylaczenia przy 20-30% wskazania. Reklamacje z tym objawem kwalifikuja sie do wymiany baterii lub urzadzenia w ramach gwarancji. |
| nexon-x15-creator-battery-not-affected | Nexon X15 Creator (12) | informational | none | none | Wariant Creator NIE jest objety problemem baterii modelu X15 (inne ogniwo, 80 Wh). |
| aurix-probook-14-oled-flicker | Aurix ProBook 14 (3) | not qualifying | firmware update | none | Sporadyczne migotanie ekranu OLED przy 90 Hz po aktualizacji sterownika 31.0.101 - usuwane aktualizacja firmware, nie kwalifikuje sie jako wada sprzetowa. |
| aurix-view-27q-dead-subpixels | Aurix View 27Q (8) | not qualifying | within norm | none | Do 3 martwych subpikseli miesci sie w normie ISO - nie kwalifikuje sie do reklamacji. |
| pixelon-p9-pro-back-glass | Pixelon P9 Pro (5) | user damage | paid repair offer | none | Szklo tylne podatne na pekniecia przy upadku z <1 m - uszkodzenie mechaniczne, nie podlega gwarancji, mozliwa platna naprawa. |
| velar-watch-2-diving | Velar Watch 2 (10) | user damage | none | none | Uszczelnienie 5 ATM - uszkodzenia po nurkowaniu z aparatura nie podlegaja gwarancji. |
| sonicwave-anc-700-earcup-crackle | SonicWave ANC 700 (9) | qualifying | unit replacement | purchased on or before 2024-10-31 (first batches up to 2024-10) | Pierwsze partie (do 2024-10): trzeszczenie prawej sluchawki przy ANC - wada uznawana, wymiana na nowy egzemplarz. |
| nexon-x13-air-hinges | Nexon X13 Air (2) | informational | none | none | Zawiasy wrazliwe na otwieranie za rog pokrywy. |
| nexon-tab-s8-stylus-separate | Nexon Tab S8 (7) | informational | none | none | Rysik sprzedawany osobno - brak rysika nie jest brakiem kompletu. |

Notes:
- Hinge damage on the Nexon X13 Air caused by misuse (opening by the lid corner) is user damage (C2).
- Pixelon P9 Lite (6), Velar Slim 17 (4) and PrimeLink AX6 Router (11) have product cards with no serial defects; no known issue applies.
- The other products have no product card and therefore no known-issue data; known-issue rules are not applicable for them.
