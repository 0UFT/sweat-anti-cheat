# Sweat Anti-Cheat — Sweat Studios

Interfața inițială pentru platforma Sweat Anti-Cheat. Include pagina principală, înregistrare, conectare, zona personală și o pagină Control Center protejată prin rol.

## Structura proiectului

```text
Sweat-Anti-Cheat-Starter/
├── index.html
├── register.html
├── login.html
├── dashboard.html
├── admin.html
├── assets/
│   ├── styles.css
│   ├── app.js
│   ├── auth.js
│   ├── dashboard.js
│   ├── admin.js
│   ├── supabase-client.js
│   └── supabase-config.js
└── supabase/
    └── schema.sql
```

## 1. Configurează Supabase

1. Deschide proiectul tău în Supabase.
2. Intră în **Project Settings → API** (în unele versiuni apare ca **Project Settings → API Keys**).
3. Copiază **Project URL** și cheia **Publishable** (`sb_publishable_...`) sau cheia publică `anon` dacă proiectul încă folosește formatul vechi.
4. Deschide `assets/supabase-config.js` și înlocuiește valorile placeholder:

```js
export const SUPABASE_URL = 'https://PROJECT-REF.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_...';
```

Cheia publică este destinată browserului. Nu pune în fișierul acesta `service_role`, `secret key`, parola bazei de date sau tokenuri private.

## 2. Creează tabelul de profiluri

1. Deschide **SQL Editor → New query** în Supabase.
2. Copiază tot conținutul din `supabase/schema.sql`.
3. Apasă **Run**.
4. Un rezultat de tip `Success. No rows returned` este normal pentru acest script.

## 3. Activează confirmarea emailului

În Supabase, intră la **Authentication → URL Configuration** și setează:

- **Site URL**: adresa GitHub Pages a site-ului tău, de exemplu `https://USERNAME.github.io/REPOSITORY/`.
- **Redirect URLs**: adaugă aceeași adresă și adresa `.../dashboard.html`.

Pentru testare locală, poți adăuga și `http://localhost:5500/**` în Redirect URLs.

Dacă folosești confirmarea emailului, utilizatorul va trebui să confirme emailul înainte să se poată conecta.

## 4. Acordă rolul Owner contului tău

1. Înregistrează-te normal prin `register.html` și confirmă adresa de email.
2. În Supabase → SQL Editor, rulează comanda de mai jos, înlocuind emailul cu adresa contului tău:

```sql
update public.profiles
set role = 'owner'
where lower(email) = lower('adresa-ta@email.com');
```

Nu adăuga un câmp de rol în formularul de înregistrare. Utilizatorii nu trebuie să își poată acorda singuri privilegii.

## 5. Publică pe GitHub Pages

În repository-ul tău, încarcă fișierele și păstrează structura folderelor exact așa cum apare mai sus. Apoi mergi la **Settings → Pages**, selectează branch-ul `main` și folderul `/ (root)`.

## 6. Testează local

Nu deschide paginile HTML prin dublu-click (`file://`), deoarece modulele JavaScript și Supabase au nevoie de un server local. Poți folosi VS Code + extensia Live Server sau Python:

```bash
python -m http.server 5500
```

Apoi deschide `http://localhost:5500`.

## Ce este inclus acum

- Pagina principală responsive.
- Formulare de înregistrare și conectare prin Supabase Auth.
- Confirmare de parolă și buton de afișare a parolei.
- Cerere de resetare a parolei.
- Profil personal care citește datele din tabelul `profiles`.
- Control Center care verifică rolul `owner` / `admin`.
- Politici RLS pentru ca utilizatorii să nu poată citi profilurile altor utilizatori.

## Ce nu este încă implementat

PIN Manager, limitele zilnice, bonusurile SweatAC+, scanările și rapoartele nu sunt active încă. Urmează să fie adăugate prin funcții backend securizate, nu prin logică de încredere în browser.

## Notă de securitate

Repository-ul poate fi public, dar datele utilizatorilor trebuie păstrate în Supabase cu RLS activ. În browser se folosește doar cheia publică. Nu dezactiva RLS și nu publica niciodată chei secrete sau parole.
