# sweat-file-scan Edge Function

Aceasta functie foloseste un adaptor optional pentru Bouncer si tine cheia API exclusiv pe server.

## Atentie inainte de activare

- Nu activa integrarea pentru utilizatori pana cand nu ai confirmare scrisa ca furnizorul permite integrarea intr-o platforma cu mai multi utilizatori.
- Termenii publicati de Bouncer interzic revanzarea sau redistribuirea serviciului fara acord scris.
- Fisierele sunt trimise direct catre furnizorul extern. Politica Bouncer spune ca fisierele sunt sterse in maximum 24 de ore, iar metadatele si rezultatele scanarii pot fi pastrate.
- Nu incarca documente personale, parole, date private sau fisiere pe care nu ai dreptul sa le trimiti.

## Deploy

1. Deployeaza functia cu numele `sweat-file-scan`.
2. In Supabase Edge Function Secrets, adauga `BOUNCER_API_KEY`.
3. Seteaza `BOUNCER_INTEGRATION_APPROVED=true` numai dupa acordul scris al furnizorului.
4. Pastreaza `SUPABASE_SERVICE_ROLE_KEY` doar in secretele Edge Function; nu-l pune in GitHub.

Functia asteapta `SUPABASE_URL`, `SUPABASE_ANON_KEY` (sau `SUPABASE_PUBLISHABLE_KEY`) si `SUPABASE_SERVICE_ROLE_KEY` in mediul Edge Functions.

Daca cheia Bouncer sau aprobarea lipseste, functia refuza scanarea cu HTTP 503.
