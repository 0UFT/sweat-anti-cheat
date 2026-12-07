# Sweat Anti-Cheat - Sweat Studios

Website static pentru GitHub Pages, cu aspect inspirat de panourile Minecraft: fundal in carouri discrete, suprafete inchise, butoane clare si accente verde-olive. Interfata este in romana fara diacritice.

## Structura

```text
Sweat-Anti-Cheat/
├── index.html
├── register.html
├── login.html
├── dashboard.html
├── admin.html
├── terms.html
├── styles.css
├── assets/
│   ├── brand-mark.svg
│   ├── checker.svg
│   ├── app.js
│   ├── auth.js
│   ├── dashboard.js
│   ├── admin.js
│   ├── supabase-client.js
│   └── supabase-config.js
└── supabase/
    └── schema.sql
```

## Publicare pe GitHub Pages

1. Extrage arhiva ZIP.
2. Incarca TOT continutul folderului `Sweat-Anti-Cheat-Complete` in radacina repository-ului GitHub. Nu incarca doar ZIP-ul.
3. Verifica sa existe `index.html` si `styles.css` direct in radacina repository-ului.
4. In GitHub: Settings -> Pages -> Build and deployment -> Deploy from a branch -> `main` -> `/(root)`.
5. Salveaza si asteapta publicarea. La prima deschidere foloseste `Ctrl + F5`.

## Configurare Supabase

Fisierul `assets/supabase-config.js` este inclus in pachet ca sablon. Trebuie completat cu Project URL si Publishable key din proiectul tau Supabase. Pasii sunt si in `CONFIGURARE-SUPABASE.txt`. Valorile reale nu pot fi ghicite sau generate local, deoarece apartin proiectului tau.


1. Deschide Supabase -> Project Settings -> API.
2. Copiaza Project URL si Publishable key.
3. Completeaza valorile in `assets/supabase-config.js`.
4. In Supabase SQL Editor, ruleaza `supabase/schema.sql`.
5. In Authentication -> URL Configuration, adauga URL-ul GitHub Pages la Site URL si Redirect URLs. Pentru proiect Pages, URL-ul arata de forma `https://USERNAME.github.io/REPOSITORY/`.
6. In Authentication -> Providers -> Email, configureaza confirmarea emailului.

Nu publica niciodata `service_role`, secret keys sau parola bazei de date.

## Acorda rolul Owner

Dupa inregistrare si confirmarea emailului, deschide SQL Editor si ruleaza comanda de mai jos, inlocuind adresa cu emailul contului tau:

```sql
update public.profiles
set role = 'owner'
where lower(email) = lower('ADRESA_TA_DE_EMAIL');
```

Nu adauga aceasta comanda in fisierele publice ale site-ului.

## Ce functioneaza in aceasta versiune

- Pagina publica, navigarea si layout adaptiv.
- Pagini de inregistrare si conectare prin Supabase Auth, dupa configurarea cheilor.
- Resetare parola prin email.
- Citirea profilului propriu dupa conectare.
- Verificare de rol pentru Control Center.
- Schema initiala cu RLS pentru profiluri, PIN-uri, bonusuri, rapoarte si jurnal.
- Pagini demo pentru dashboard si Control Center cand Supabase nu este configurat.

## Ce nu este implementat inca

- Generarea, validarea si consumarea PIN-urilor.
- Limitele zilnice si planurile Sweat AC+.
- Acordarea de bonusuri si administrarea utilizatorilor.
- Scannerul din aplicatia Windows si analiza de fisiere.

Operatiile de mai sus trebuie implementate prin functii server-side cu verificarea rolului si a limitelor. Nu activa scrierea directa din browser pentru date sensibile. O pagina HTML publica nu poate proteja prin ea insasi un panou: protectia reala vine din autentificare, RLS si verificarile server-side.

## Design

- Fundal inchis cu textura discreta in carouri, inspirata de interfetele Minecraft.
- Paleta controlata: carbune, gri cald si verde-olive.
- Colturi de 3-6 px, borduri fine si umbre discrete.
- Titluri cu contrast clar; etichete tehnice monospace si text de corp lizibil.
- Textele interfetei sunt in romana fara diacritice.
