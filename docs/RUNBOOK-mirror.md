# RUNBOOK: lustro repozytorium na lokalnym Gitea

Jak publikować `maciejszulia/agrocamping-net` na lokalnej instancji Gitea
(kontener `gitea`, obraz `gitea/gitea:28.3.0`, HTTP `http://127.0.0.1:3400`)
za pomocą trwałych poświadczeń użytkownika maszynowego — bez tymczasowych kont
admina. Stan: 2026-12-11.

## Użytkownik maszynowy

- Login: **`agro-mirror`** (konto zwykłe, `IsAdmin=false`, utworzone przez
  `docker exec -u git gitea gitea admin user create --username agro-mirror
  --random-password --must-change-password=false --access-token
  --access-token-name agro-push --access-token-scopes write:repository`).
- Uprawnienia w repozytorium `maciejszulia/agrocamping-net`: **collaborator,
  permission `write`** (nadane raz, przetrwa usunięcie wszystkich kont
  adminów używanych doraźnie).
- Token: `agro-push`, zakres **wyłącznie `write:repository`** (push do repo).
  Nie ma uprawnień administracyjnych ani dostępu do innych repozytoriów.

## Poświadczenia: lokalizacja i format

- Plik: **`~/.local/state/agrocamping-gitea-credentials`**, uprawnienia
  **`600`**, poza working tree repozytorium (nigdy w `/home/ms/agrocamping-net`).
- Format: git credential store, jedna linia:

      http://agro-mirror:<TOKEN>@127.0.0.1:3400

- Podpięcie pod konkretne repo (konfiguracja **lokalna**, nie globalna):

      git config --local credential.http://127.0.0.1:3400.helper \
        "store --file=$HOME/.local/state/agrocamping-gitea-credentials"

- W repo remote o nazwie `gitea` wskazuje na
  `http://127.0.0.1:3400/maciejszulia/agrocamping-net.git`.

## Zakaz commitowania poświadczeń

- Plik z tokenem lives wyłącznie pod `~/.local/state/` — nigdy w repo, nigdy
  w `.git/config` ztokenizowany, nigdy w skryptach ani dokumentach trackowanych
  przez gita.
- Nie dodawać `~/.local/state/agrocamping-gitea-credentials` do żadnego
  `.gitignore`-owanego katalogu w repo; ścieżka jest celowo poza worktree.
- Token ma zakres tylko `write:repository` — nawet wyciek nie daje dostępu do
  admina ani do innych repozytoriów.

## Test pusha (procedura weryfikacyjna)

    cd /home/ms/agrocamping-net
    GIT_TERMINAL_PROMPT=0 git push gitea main

Oczekiwany wynik: **exit 0**, bez pytań o login/hasło („Everything up-to-date”
albo lista wypychanych refów). `GIT_TERMINAL_PROMPT=0` gwarantuje, że git nie
zapyta interaktywnie o poświadczenia — jeśli zawiodą, polecenie padnie, a nie
„ucieszy się”.

### Pomiar pusha bez tmp-admina (2026-12-11)

Weryfikacja, że push działa wyłącznie na trwałych poświadczeniach:

1. Konta tymczasowe (wzorzec `tmp-mirror*`) zostały usunięte; jedyni
   użytkownicy to `maciejszulia` (admin) i `agro-mirror`:

       docker exec -u git gitea gitea admin user list
       # ID  Username       ... IsAdmin
       # 1   maciejszulia   ... true
       # 8   agro-mirror    ... false

2. Po usunięciu konta tymczasowego powtórzono test pusha — nadal **exit 0**:

       GIT_TERMINAL_PROMPT=0 git push gitea main   # Everything up-to-date

3. `git ls-remote gitea refs/heads/main` zwraca ten sam SHA co lokalny `main`
   (`81d2620…`), czyli uwierzytelnienie tokenize przeszło przez sieć.

Wniosek: publikacja lustra nie zależy od żadnego konta tymczasowego; wystarczy
utrzymać użytkownika `agro-mirror`, collaborator-write i plik credentiale.

## Rotacja tokenu

1. Zaloguj się do Gitea jako `maciejszulia` (Web UI, `http://127.0.0.1:3400`).
2. Settings → Applications → Generate New Token (zakres `write:repository`),
   skopiuj nowy token (jednorazowo widoczny).
3. Podmień linię w `~/.local/state/agrocamping-gitea-credentials` na nową
   (`http://agro-mirror:<NOWY_TOKEN>@127.0.0.1:3400`), utrzymaj `chmod 600`.
4. Sprawdź: `GIT_TERMINAL_PROMPT=0 git push gitea main` (exit 0).
5. Odbierz stary token (Delete) w tej samej sekcji Settings → Applications.

Jeśli hasło/logowanie `maciejszulia` jest niedostępne, odtwórz komplet z punktu
„Użytkownik maszynowy” (nowy token przy tworzeniu użytkownika) i usuń stare
konto: `docker exec -u git gitea gitea admin user delete --username agro-mirror`.

## Usuwanie użytkownika `agro-mirror`

    docker exec -u git gitea gitea admin user delete --username agro-mirror
    rm -f ~/.local/state/agrocamping-gitea-credentials
    git -C /home/ms/agrocamping-net config --local --unset credential.http://127.0.0.1:3400.helper

Po usunięciu push na `gitea` musi przestać działać (brak poświadczeń) — to
spodziewany test, że konto faktycznie zniknęło. Dowód: `docker exec -u git
gitea gitea admin user list` nie zawiera `agro-mirror`.
