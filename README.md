# Sweat Anti-Cheat — Sweat Studios

Prima etapă funcțională: conturi și autentificare prin Supabase Auth.

## Ce include

- `index.html` — pagina principală.
- `register.html` — creare cont cu email și parolă.
- `login.html` — conectare.
- `dashboard.html` — profil și detalii cont.
- `assets/supabase-config.js` — URL-ul Supabase și cheia publică (publishable key).
- `assets/auth.js`, `assets/dashboard.js` — logica de autentificare și profil.
- `supabase/schema.sql` — tabelul de profiluri, trigger la înregistrare și politici RLS.

Generarea PIN-urilor, bonusurile, rolurile administrative editabile și scannerul NU sunt încă activate. Le vom adăuga în etape separate, după testarea conturilor și a securității bazei de date.

## 1. Creează proiectul Supabase

1. Creează un proiect nou în Supabase.
2. Deschide **SQL Editor**.
3. Deschide `supabase/schema.sql`, copiază tot conținutul și rulează-l o singură dată.
4. Din **Project Settings → API** copiază Project URL și cheia publică (`publishable` sau cheia `anon` legacy).
5. Completează aceste valori în `assets/supabase-config.js`.

**Nu folosi niciodată `service_role`, `secret key`, parola bazei de date sau alte chei privilegiate în fișierele site-ului.** Repository-ul este public. Cheia publishable/anon este destinată clientului browser și este protejată de politicile RLS din SQL.

## 2. Configurează confirmarea emailului

În Supabase, deschide **Authentication → URL Configuration**:

- Setează Site URL la adresa GitHub Pages a proiectului tău.
- Adaugă adresa GitHub Pages a proiectului în Redirect URLs.
- Pentru test local, poți adăuga și `http://localhost:5500/**` dacă folosești un server local pe acel port.

Setările exacte depind de numele contului și repository-ului tău. De exemplu, adresa GitHub Pages are de obicei forma `https://USERNAME.github.io/REPOSITORY/`.

## 3. Publică pe GitHub Pages

1. Încarcă în repository toate fișierele și păstrează folderul `assets` și folderul `supabase`.
2. În GitHub, intră la **Settings → Pages**.
3. Alege publicarea din branch-ul `main`, folderul `/ (root)`.
4. Salvează și deschide adresa publicată.

## 4. Creează primul cont Owner

1. Deschide site-ul publicat și creează cont cu adresa de email pe care vrei să o folosești ca Owner.
2. Confirmă emailul și conectează-te o dată, astfel încât rândul din `profiles` să fie creat.
3. Deschide Supabase → **SQL Editor** și rulează comanda de mai jos, înlocuind adresa cu emailul tău exact:

```sql
update public.profiles
set role = 'owner'
where lower(email) = lower('EMAILUL_TAU');
```

4. Deconectează-te și conectează-te din nou. Dashboard-ul va afișa rolul OWNER.

Nu oferi nimănui acces la contul Owner sau la cheile privilegiate Supabase.

## 5. Testează

- Înregistrare cu un email valid.
- Confirmare email.
- Conectare și deconectare.
- Profilul afișează emailul, rolul și planul.
- Un utilizator conectat nu poate citi profilul altui utilizator prin client.
- Un utilizator nu își poate modifica singur rolul sau planul prin browser.

Dacă folosești GitHub Pages, ține minte că site-ul este public. Protecția datelor vine din autentificare, permisiuni de server și RLS, nu din faptul că linkul este greu de ghicit.

### Setarea contului Owner indicat

Ai menționat `smituureal@gmail.com` ca adresă pentru contul de Owner. După ce creezi contul și confirmi emailul, poți rula această comandă în SQL Editor:

```sql
update public.profiles
set role = 'owner'
where lower(email) = lower('smituureal@gmail.com');
```

Verifică adresa înainte de rulare. Dacă ai scris-o greșit sau folosești alt email, înlocuiește-o cu adresa exactă a contului tău.
