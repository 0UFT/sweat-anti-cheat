# Sweat Anti-Cheat - Pixel Edition + PIN Manager + Bonusuri

Acesta este pachetul complet pentru GitHub Pages. Textele sunt in romana fara diacritice.

## Continut
- `index.html`, `register.html`, `login.html`, `dashboard.html`, `admin.html`, `scanner.html`, `terms.html`
- `styles.css`
- `assets/` - modulele frontend si configurarea publica Supabase
- `supabase/schema.sql` - schema initiala (deja folosita)
- `supabase/pin-manager.sql` - PIN Manager V1 (deja folosit)
- `supabase/bonuses-and-file-scanner.sql` - migrare noua pentru bonusuri flexibile si istoricul File Scanner
- `supabase/functions/sweat-file-scan/index.ts` - Edge Function pentru integrarea optionala a furnizorului extern

## Instalare pe GitHub
1. Extrage arhiva.
2. Inlocuieste continutul repository-ului GitHub cu tot continutul folderului.
3. Pastreaza `assets/` si `supabase/` ca foldere la radacina.
4. Commit changes si asteapta GitHub Pages.
5. Nu inlocui `assets/supabase-config.js` cu un exemplu. Configuratia publica actuala este pastrata in arhiva.

## Migrare Supabase noua
Daca ai rulat deja `schema.sql` si `pin-manager.sql`, ruleaza ACUM o singura data:
`supabase/bonuses-and-file-scanner.sql`

Aceasta migrare:
- permite bonusuri permanente (expires_at NULL)
- adauga bonusuri: SweatAC+, PIN Boost (+5/zi), PIN-uri nelimitate/zi, File Scanner, Scanner Boost (+5/zi), Scanari nelimitate/zi si Acces Beta
- permite Owner-ului sa acorde bonusuri pe ore, zile, saptamani, luni sau ani
- permite Owner-ului sa revoce bonusuri
- actualizeaza limitele PIN si calculatorul de entitlements
- adauga istoricul privat `file_scans` (doar metadate si rezultat, fara fisiere)

## File Scanner - stare actuala
Pagina File Scanner este vizibila si este disponibila conturilor SweatAC+ sau celor cu bonus `scanner_access`. Interfata de upload este dezactivata in mod intentionat pana la conectarea unui furnizor de scanare si aprobarea termenilor sai.

Nu folosim VirusTotal Public API ca backend pentru platforma: termenii oficiali spun ca API-ul public nu poate fi folosit in produse/servicii comerciale si este limitat la 4 request-uri/minut si 500/zi.

A fost inclus un adaptor optional Bouncer in `supabase/functions/sweat-file-scan/`. Documentatia publicata de Bouncer indica 500 scanari/luna si fisiere de pana la 25 MB pe planul gratuit, dar termenii sai interzic revanzarea sau redistribuirea fara acord scris. Inainte de a activa pentru membrii SweatAC+, obtine si verifica acordul scris al furnizorului. Bouncer declara ca fisierele incarcate sunt sterse in maximum 24 de ore, dar metadatele scanarii pot ramane pastrate. Nu incarca fisiere personale/confidentiale.

Pentru activare ulterioara, deployeaza Edge Function si adauga `BOUNCER_API_KEY` ca secret pe server. Seteaza `BOUNCER_INTEGRATION_APPROVED=true` numai dupa acordul furnizorului. Nu pune nicio cheie API in GitHub sau in fisierele frontend. In lipsa acestor setari, functia raspunde cu 503 si nu accepta fisiere.

## Bonusuri - cum functioneaza
In Control Center -> Acorda Bonus, introdu emailul utilizatorului, alege un bonus, bifeaza PERMANENT sau alege o durata si unitate. Limite maxime implementate: 87.600 ore, 3.650 zile, 520 saptamani, 120 luni sau 10 ani pentru o singura acordare. Pentru mai mult, acorda din nou un bonus ulterior.

Numai Owner poate acorda/revoca bonusuri; SQL verifica rolul pe server. Nu schimba manual rolurile din browser.

## Siguranta
- Publishable Key este publica si poate ramane in frontend; Secret/service_role ramane doar in server secrets.
- File Scanner nu este antivirus garantat. Un verdict curat nu inseamna ca fisierul este sigur in toate cazurile.
- Trimite numai fisiere pe care ai dreptul sa le verifici si accepta transferul catre furnizorul extern doar dupa ce ai citit politica lui de confidentialitate.
