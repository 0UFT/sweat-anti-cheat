# Sweat Anti-Cheat — Website FIXED

Aceasta este arhiva completă pentru GitHub Pages. Fișierul CSS principal este `styles.css`, în același nivel cu `index.html`. Paginile îl încarcă prin `./styles.css`. Am inclus și o copie `assets/styles.css` pentru compatibilitate cu structura anterioară, dar nu trebuie să muți fișierul CSS din rădăcină.

## Structura corectă

```text
repository/
├── index.html
├── register.html
├── login.html
├── dashboard.html
├── admin.html
├── styles.css
├── .nojekyll
├── assets/
│   ├── styles.css        (copie de compatibilitate)
│   ├── app.js
│   ├── auth.js
│   ├── dashboard.js
│   ├── admin.js
│   ├── supabase-client.js
│   └── supabase-config.js
└── supabase/
    └── schema.sql
```

## IMPORTANT — încărcare în GitHub

1. Descarcă ZIP-ul și extrage-l pe calculator.
2. Deschide folderul `Sweat-Anti-Cheat-Website-FIXED`.
3. Selectează **tot conținutul din interiorul folderului** (inclusiv `styles.css`, `assets`, `supabase` și `.nojekyll`).
4. Încarcă acel conținut direct în rădăcina repository-ului GitHub. Nu încărca folderul `Sweat-Anti-Cheat-Website-FIXED` ca subfolder în repository.
5. În GitHub verifică să existe `styles.css` lângă `index.html`, nu doar în `assets/`.
6. Pentru GitHub Pages: Settings → Pages → Deploy from a branch → `main` → `/(root)`.
7. După publicare, deschide `https://USERNAME.github.io/REPOSITORY/styles.css` (înlocuiește USERNAME și REPOSITORY) — trebuie să vezi text CSS, nu 404. Apoi reîncarcă pagina cu Ctrl+F5.

## Configurare Supabase

Deschide `assets/supabase-config.js` și înlocuiește valorile placeholder cu Project URL și Publishable Key din Supabase → Project Settings → API. În browser se folosește doar cheia publicabilă. Nu introduce `service_role`, secret key sau parola bazei de date în repository.

Rulează `supabase/schema.sql` în Supabase → SQL Editor. După înregistrarea contului Owner, acordă rolul numai prin SQL Editor, conform instrucțiunii comentate la finalul fișierului SQL.

## Funcționalitate

- Pagini publice și navigare responsive.
- Formulare de signup/login prin Supabase după configurarea URL-ului și Publishable Key.
- Afișarea profilului contului autentificat.
- Verificare server-side a rolului în pagina Admin prin datele protejate cu RLS.

PIN Manager, bonusurile, SweatAC+ și scanarea de fișiere sunt încă module planificate, nu funcții active în această versiune.
