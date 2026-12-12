# Sweat Anti-Cheat - Pixel Edition

Site-ul este construit cu HTML, CSS si JavaScript modular, pregatit pentru GitHub Pages si Supabase.

## Structura

- `index.html` - pagina principala
- `register.html` - creare cont
- `login.html` - conectare si resetare parola
- `dashboard.html` - panoul utilizatorului
- `admin.html` - Control Center pentru Owner/Admin
- `terms.html` - reguli si confidentialitate
- `styles.css` - stilul comun pixel / Minecraft pentru toate paginile
- `assets/` - scripturi si configurare Supabase
- `supabase/schema.sql` - schema initiala a bazei de date

## Publicare pe GitHub Pages

1. Extrage arhiva.
2. Incarca TOT continutul folderului `Sweat-Anti-Cheat-Pixel-Edition` in radacina repository-ului.
3. In repository, deschide Settings -> Pages.
4. Alege Deploy from a branch, branch `main`, folder `/ (root)`.
5. Salveaza si asteapta publicarea.

## Configurare Supabase

1. In Supabase, deschide Project Settings -> API.
2. Copiaza Project URL si Publishable Key (sau anon key legacy).
3. Completeaza valorile in `assets/supabase-config.js`.
4. In SQL Editor, ruleaza continutul din `supabase/schema.sql`.
5. In Authentication -> URL Configuration, seteaza Site URL la adresa GitHub Pages si adauga `https://UTILIZATOR.github.io/REPOSITORY/login.html` la Redirect URLs.
6. Creeaza-ti contul pe site. Dupa ce profilul apare, acorda rolul Owner in SQL Editor:

```sql
update public.profiles
set role = 'owner'
where lower(email) = lower('ADRESA_TA_DE_EMAIL');
```

Nu pune niciodata service_role, Secret Key, parola bazei de date sau tokenuri private in acest repository.

## Ce este activ si ce nu

- Inregistrarea si conectarea folosesc Supabase Auth dupa completarea configuratiei.
- Dashboard-ul citeste profilul, PIN-urile, rapoartele si bonusurile permise prin RLS.
- Control Center verifica rolul Owner/Admin si afiseaza statistici si conturi recente.
- Generarea PIN-urilor, acordarea bonusurilor si scanarea nu sunt activate inca. Aceste operatii trebuie implementate prin functii server-side cu validare de rol si limite, nu direct din browser.

## Testare locala

Nu deschide paginile prin `file://`. Ruleaza un server local, de exemplu din folder:

```bash
python -m http.server 8000
```

Apoi deschide `http://localhost:8000`.
