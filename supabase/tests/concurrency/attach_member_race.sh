#!/usr/bin/env bash
# =============================================================================
# Tests de concurrence — public.attach_member
#   E1 (revue 04E, correction 04F) : deux admins de tenants différents
#      rattachent simultanément le même compte libre Z.
#   G6 (revue 04G, mission 04H) : deux admins du même tenant se retirent
#      simultanément ; il doit rester exactement un admin actif.
# =============================================================================
# Deux connexions PostgreSQL INDÉPENDANTES, deux transactions concurrentes.
#
# Exigences vérifiées pour chaque scénario :
#   E1  - une seule opération validée réussit, l'autre échoue avec un message
#         métier EXACT ('user belongs to another tenant[ (concurrent attach|insert)]') ;
#       - le tenant final de Z est celui de l'opération gagnante ;
#       - aucun autre profil n'est modifié.
#   G6  - un seul retrait réussit, l'autre échoue avec 'forbidden: last active admin' ;
#       - il reste exactement un admin actif (celui dont le retrait a échoué) ;
#       - aucun autre profil n'est modifié.
#   G4  - contention RÉELLE : une session a démarré son appel avant la fin de la
#         transaction de l'autre et ne l'a terminé qu'après (attente mesurée).
#         Obligatoire pour les scénarios déterministes ; pour les scénarios à
#         timing variable, au moins MIN_CONTENDED_PCT % doivent être contendus ;
#         une erreur « concurrent attach/insert » sans contention est une incohérence.
#
# EXÉCUTION : UNIQUEMENT sur une instance Supabase LOCALE, entièrement vide
# (toutes les tables de public et private, et auth.users).
#   bash supabase/tests/concurrency/attach_member_race.sh
# Variables :
#   PSQL_CMD           commande psql (défaut : docker exec dans le conteneur du laboratoire) ;
#                      toute autre valeur exige CONFIRM_LOCAL_LAB=1
#   LOG_DIR            dossier des journaux (défaut : ./attach_member_race_logs)
#   ITER               E1, itérations à timing variable (défaut : 12)
#   STRESS             E1, départs simultanés sans profil (défaut : 20)
#   LA_ITER            G6, itérations à timing variable (défaut : 10)
#   MIN_CONTENDED_PCT  part minimale de scénarios variables contendus (défaut : 50)
# Fixtures : préfixe 60000000-, supprimées en sortie, y compris sur SIGINT/SIGTERM
# (sessions enfants arrêtées, connexions de test terminées).
# Codes de sortie : 0 succès, 1 échec de test, 2 refus (base non vide, connexion,
# PSQL_CMD non confirmé), 3 erreur de préparation, 130/143 interruption.
# =============================================================================
set -u

DEFAULT_PSQL="docker exec -i supabase_db_facturier-supabase-lab psql -U postgres -d postgres"
PSQL_CMD=${PSQL_CMD:-$DEFAULT_PSQL}
if [ "$PSQL_CMD" != "$DEFAULT_PSQL" ] && [ "${CONFIRM_LOCAL_LAB:-0}" != "1" ]; then
  echo "Refus : PSQL_CMD personnalisé. Exporter CONFIRM_LOCAL_LAB=1 pour confirmer une base LOCALE." >&2
  exit 2
fi
LOG_DIR=${LOG_DIR:-./attach_member_race_logs}
ITER=${ITER:-12}
STRESS=${STRESS:-20}
LA_ITER=${LA_ITER:-10}
MIN_CONTENDED_PCT=${MIN_CONTENDED_PCT:-50}
mkdir -p "$LOG_DIR" || exit 2
RUN_ID=$(date +%Y%m%d-%H%M%S)-$$
SUMMARY="$LOG_DIR/summary-$RUN_ID.log"
APP="attach_member_race_$RUN_ID"          # application_name des sessions de test
R1="$LOG_DIR/.r1-$RUN_ID"; R2="$LOG_DIR/.r2-$RUN_ID"
: > "$SUMMARY"

log() { echo "$*" | tee -a "$SUMMARY"; }
q()   { $PSQL_CMD -X -q -t -A -v ON_ERROR_STOP=1 "$@"; }
die() { log "ARRÊT : $*"; exit 3; }
flt() { awk -v a="$1" -v b="$2" 'BEGIN { exit !(a + 0 <  b + 0) }'; }
fge() { awk -v a="$1" -v b="$2" 'BEGIN { exit !(a + 0 >= b + 0) }'; }

TA=60000000-0000-4000-a000-0000000000a1
TB=60000000-0000-4000-a000-0000000000b1
ADM_A=60000000-0000-4000-b000-0000000000a1
ADM_A2=60000000-0000-4000-b000-0000000000a3
ADM_B=60000000-0000-4000-b000-0000000000b1
MEM_A=60000000-0000-4000-b000-0000000000a2
MEM_B=60000000-0000-4000-b000-0000000000b2
Z=60000000-0000-4000-b000-0000000000e1

# --- Garde-fou : base réellement vide (avant toute écriture, sans nettoyage) --
nonempty=$(q <<'SQL'
select coalesce(string_agg(t.name || '=' || t.n, ', ' order by t.name), '')
from (
  select schemaname || '.' || tablename as name,
         (xpath('/row/c/text()',
                query_to_xml(format('select count(*) as c from %I.%I', schemaname, tablename),
                             false, true, '')))[1]::text::bigint as n
    from pg_tables
   where schemaname in ('public', 'private')
  union all
  select 'auth.users', count(*) from auth.users
) t
where t.n > 0;
SQL
) || { echo "Refus : connexion impossible." >&2; exit 2; }
if [ -n "$nonempty" ]; then
  echo "Refus : base non vide ($nonempty). Instance locale entièrement vide exigée." >&2
  exit 2
fi

# --- Nettoyage garanti (fin normale, erreur, SIGINT, SIGTERM) ----------------
CLEANED=0
cleanup() {
  [ "$CLEANED" = 1 ] && return
  CLEANED=1
  trap - INT TERM
  local pids; pids=$(jobs -pr)
  if [ -n "$pids" ]; then kill $pids 2>/dev/null; fi
  wait 2>/dev/null
  echo "select count(pg_terminate_backend(pid)) from pg_stat_activity where application_name = '$APP' and pid <> pg_backend_pid();" | q >/dev/null 2>&1
  q >/dev/null 2>&1 <<SQL
delete from auth.users where id::text like '60000000-%';
delete from public.tenants where id::text like '60000000-%';
SQL
  local rest
  rest=$(echo "select (select count(*) from public.tenants where id::text like '60000000-%') || '/' || (select count(*) from auth.users where id::text like '60000000-%') || '/' || (select count(*) from public.profiles where id::text like '60000000-%');" | q 2>/dev/null)
  log "Nettoyage : résidus tenants/utilisateurs/profils = ${rest:-inconnu}"
  rm -f "$R1" "$R2"
}
on_signal() { log "Interruption ($1) : arrêt des sessions et nettoyage"; exit "$2"; }
trap cleanup EXIT
trap 'on_signal INT 130' INT
trap 'on_signal TERM 143' TERM

# --- Fixtures (contrôlées) ---------------------------------------------------
q >/dev/null <<SQL || die "création des fixtures"
insert into public.tenants (id, name, status) values ('$TA','race-A','active'), ('$TB','race-B','active');
insert into auth.users (id, email) values
  ('$ADM_A','adm-a@race.test'), ('$ADM_A2','adm-a2@race.test'), ('$ADM_B','adm-b@race.test'),
  ('$MEM_A','mem-a@race.test'), ('$MEM_B','mem-b@race.test'), ('$Z','z@race.test');
insert into public.profiles (id, tenant_id, email, role, is_active) values
  ('$ADM_A','$TA','adm-a@race.test','admin',true), ('$ADM_A2','$TA','adm-a2@race.test','admin',true),
  ('$ADM_B','$TB','adm-b@race.test','admin',true),
  ('$MEM_A','$TA','mem-a@race.test','user',true),  ('$MEM_B','$TB','mem-b@race.test','user',true);
SQL
fx=$(echo "select (select count(*) from public.tenants where id::text like '60000000-%') || '/' || (select count(*) from auth.users where id::text like '60000000-%') || '/' || (select count(*) from public.profiles where id::text like '60000000-%');" | q) || die "contrôle des fixtures"
[ "$fx" = "2/6/5" ] || die "fixtures inattendues (tenants/utilisateurs/profils = $fx, attendu 2/6/5)"

log "attach_member : $(echo "select md5(prosrc) from pg_proc where proname = 'attach_member';" | q)"
log "fixtures : $fx (tenants/utilisateurs/profils)"

reset_z() { # $1 = profile | noprofile
  local st
  if [ "$1" = "profile" ]; then
    q >/dev/null <<SQL || die "reset_z($1)"
insert into public.profiles (id, tenant_id, email, role, is_active) values ('$Z', null, 'z@race.test', 'user', true)
on conflict (id) do update set tenant_id = null, role = 'user', is_active = true;
SQL
    st=$(echo "select coalesce(tenant_id::text, 'NULL') || '/' || role || '/' || is_active from public.profiles where id = '$Z';" | q) || die "reset_z($1)"
    [ "$st" = "NULL/user/true" ] || die "reset_z($1) : état de Z = '$st', attendu NULL/user/true"
  else
    echo "delete from public.profiles where id = '$Z';" | q >/dev/null || die "reset_z($1)"
    st=$(echo "select count(*) from public.profiles where id = '$Z';" | q) || die "reset_z($1)"
    [ "$st" = "0" ] || die "reset_z($1) : Z possède encore un profil"
  fi
}
active_admins_a() { echo "select count(*) from public.profiles where tenant_id = '$TA' and role = 'admin' and is_active;" | q; }
reset_admins() {
  local st
  echo "update public.profiles set role = 'admin', is_active = true where id in ('$ADM_A', '$ADM_A2');" | q >/dev/null || die "reset_admins"
  st=$(active_admins_a) || die "reset_admins"
  [ "$st" = "2" ] || die "reset_admins : $st admin(s) actif(s) dans race-A, attendu 2"
}
snapshot() { # empreinte des profils de test, hors Z et hors identifiants passés en argument
  local excl="'$Z'" id
  for id in "$@"; do excl+=",'$id'"; done
  echo "select string_agg(id || ':' || coalesce(tenant_id::text, '-') || ':' || role || ':' || is_active, ',' order by id) from public.profiles where id::text like '60000000-%' and id not in ($excl);" | q || die "snapshot"
}
# Un snapshot n'est exploitable que s'il est non vide, sur une seule ligne et complet :
# une entrée par profil, séparées par des virgules (aucun champ ne peut contenir de
# virgule ni de retour à la ligne : UUID, '-', rôle contraint par profiles_role_check,
# booléen). E1 : 5 profils (fixtures hors Z) ; G6 : 3 (hors Z, ADM_A et ADM_A2).
# À appeler hors substitution de commande, pour que die arrête le script.
SNAP_E1=5
SNAP_G6=3
check_snapshot() { # $1 libellé, $2 nombre de profils attendu, $3 contenu
  local -a parts; local p
  [ -n "$3" ] || die "snapshot vide ($1)"
  case "$3" in
    *$'\n'*) die "snapshot sur plusieurs lignes ($1)" ;;
    *,)      die "snapshot mal formé ($1) : entrée finale vide" ;;
  esac
  IFS=',' read -r -a parts <<< "$3"
  [ "${#parts[@]}" -eq "$2" ] || die "snapshot incomplet ($1) : ${#parts[@]} profil(s), attendu $2"
  for p in "${parts[@]}"; do [[ "$p" == 60000000-*:*:*:* ]] || die "snapshot illisible ($1) : entrée '$p'"; done
}

# Session indépendante : $1 libellé, $2 sub, $3 délai initial, $4 maintien après l'appel,
# $5 commit|rollback, $6 instruction PL/pgSQL. Sortie : RESULT|...|TXEND|<époque>
session() {
  local out="$LOG_DIR/$RUN_ID-$1.log"
  $PSQL_CMD -X -q -t -A -v ON_ERROR_STOP=0 > "$out" 2>&1 <<SQL
set application_name = '$APP';
begin;
select pg_sleep($3);
select set_config('request.jwt.claims', '{"sub":"$2","role":"authenticated"}', true) is not null,
       set_config('request.jwt.claim.sub', '$2', true) is not null;
set local role authenticated;
do \$\$
declare t0 numeric := extract(epoch from clock_timestamp());
begin
  $6
  raise notice 'RESULT|OK|%|%|pid=%', round(t0, 3), round(extract(epoch from clock_timestamp()), 3), pg_backend_pid();
exception when others then
  raise notice 'RESULT|ERR|%|%|%|%|pid=%', sqlstate, sqlerrm, round(t0, 3), round(extract(epoch from clock_timestamp()), 3), pg_backend_pid();
end \$\$;
select pg_sleep($4);
do \$\$ begin raise notice 'TXEND|%', round(extract(epoch from clock_timestamp()), 3); end \$\$;
$5;
SQL
  local r t
  r=$(grep -o 'RESULT|.*' "$out" | head -1)
  t=$(grep -o 'TXEND|[0-9.]*' "$out" | head -1)
  echo "$r|$t"
}

# Analyse d'une sortie de session -> variables <préfixe>_STATUS, _STATE, _MSG, _T0, _T1, _TXEND
parse() {
  local p=$1 line=$2 a
  IFS='|' read -r -a a <<< "$line"
  if [ "${a[1]:-}" = "OK" ]; then
    printf -v "${p}_STATUS" '%s' OK;  printf -v "${p}_STATE" '%s' "";      printf -v "${p}_MSG" '%s' ""
    printf -v "${p}_T0" '%s' "${a[2]:-}"; printf -v "${p}_T1" '%s' "${a[3]:-}"; printf -v "${p}_TXEND" '%s' "${a[6]:-}"
  elif [ "${a[1]:-}" = "ERR" ]; then
    printf -v "${p}_STATUS" '%s' ERR; printf -v "${p}_STATE" '%s' "${a[2]:-}"; printf -v "${p}_MSG" '%s' "${a[3]:-}"
    printf -v "${p}_T0" '%s' "${a[4]:-}"; printf -v "${p}_T1" '%s' "${a[5]:-}"; printf -v "${p}_TXEND" '%s' "${a[8]:-}"
  else
    printf -v "${p}_STATUS" '%s' NONE; printf -v "${p}_STATE" '%s' ""; printf -v "${p}_MSG" '%s' ""
    printf -v "${p}_T0" '%s' ""; printf -v "${p}_T1" '%s' ""; printf -v "${p}_TXEND" '%s' ""
  fi
}
# Vrai si la session (t0, t1) a démarré son appel avant la fin de l'autre transaction
# (txend) et ne l'a terminé qu'après : attente effective.
waited() { [ -n "$1" ] && [ -n "$2" ] && [ -n "$3" ] && flt "$1" "$3" && fge "$2" "$3"; }
contended() { waited "$S1_T0" "$S1_T1" "$S2_TXEND" || waited "$S2_T0" "$S2_T1" "$S1_TXEND"; }

PASS=0; FAIL=0; VAR_TOTAL=0; VAR_CONTENDED=0
declare -A LOSER_PATH=()
record() { # $1 verdict, $2 genre (det|var), $3 contention (1|0), $4 ligne
  [ "$1" = PASS ] && PASS=$((PASS + 1)) || FAIL=$((FAIL + 1))
  if [ "$2" = var ]; then VAR_TOTAL=$((VAR_TOTAL + 1)); [ "$3" = 1 ] && VAR_CONTENDED=$((VAR_CONTENDED + 1)); fi
  log "$4"
}

E1_MSG_1='user belongs to another tenant'
E1_MSG_2='user belongs to another tenant (concurrent attach)'
E1_MSG_3='user belongs to another tenant (concurrent insert)'

# E1 : $1 nom, $2 profile|noprofile, $3 premier (A|B), $4 délai du second,
#      $5 maintien du premier, $6 fin du premier, $7 det|var
e1_scenario() {
  local name=$1 mode=$2 first=$3 d2=$4 hold=$5 end1=$6 kind=$7
  reset_z "$mode"
  local before; before=$(snapshot) || die "snapshot avant (E1 $name)"
  check_snapshot "avant, E1 $name" "$SNAP_E1" "$before"
  local s1 s2 t1 t2 call="perform public.attach_member('$Z'::uuid, 'user', null, null);"
  if [ "$first" = "A" ]; then s1=$ADM_A; t1=$TA; s2=$ADM_B; t2=$TB; else s1=$ADM_B; t1=$TB; s2=$ADM_A; t2=$TA; fi
  session "$name-1-$first" "$s1" 0 "$hold" "$end1" "$call" > "$R1" &
  session "$name-2" "$s2" "$d2" 0 commit "$call" > "$R2" &
  wait
  local r1 r2; r1=$(cat "$R1"); r2=$(cat "$R2")
  parse S1 "$r1"; parse S2 "$r2"
  local final; final=$(echo "select coalesce(tenant_id::text, 'NULL') || '/' || role || '/' || is_active from public.profiles where id = '$Z';" | q) || die "lecture de Z"
  local after; after=$(snapshot) || die "snapshot après (E1 $name)"
  check_snapshot "après, E1 $name" "$SNAP_E1" "$after"

  local winners=0 expected="NULL" reason="" verdict=PASS c=0 s
  [ "$S1_STATUS" = OK ] && [ "$end1" = commit ] && { winners=$((winners + 1)); expected=$t1; }
  [ "$S2_STATUS" = OK ] && { winners=$((winners + 1)); expected=$t2; }
  for s in S1 S2; do
    local st="${s}_STATUS" stt="${s}_STATE" msg="${s}_MSG"
    if [ "${!st}" = NONE ]; then reason+="$s sans résultat; "; fi
    if [ "${!st}" = ERR ]; then
      if [ "${!stt}" != P0001 ] || { [ "${!msg}" != "$E1_MSG_1" ] && [ "${!msg}" != "$E1_MSG_2" ] && [ "${!msg}" != "$E1_MSG_3" ]; }; then
        reason+="$s échec non explicite (${!stt} ${!msg}); "
      else
        LOSER_PATH["${!msg}"]=$(( ${LOSER_PATH["${!msg}"]:-0} + 1 ))
      fi
    fi
  done
  contended && c=1
  [ "$winners" -eq 1 ] || reason+="succès validés=$winners; "
  [ "${final%%/*}" = "$expected" ] || reason+="tenant final=${final%%/*} attendu=$expected; "
  [ "${final#*/}" = "user/true" ] || reason+="rôle/statut de Z=${final#*/}; "
  [ "$before" = "$after" ] || reason+="autres profils modifiés; "
  if [ "$kind" = det ] && [ "$c" = 0 ]; then reason+="aucune contention mesurée; "; fi
  if [ "$c" = 0 ] && { [ "$S1_MSG" = "$E1_MSG_2" ] || [ "$S1_MSG" = "$E1_MSG_3" ] || [ "$S2_MSG" = "$E1_MSG_2" ] || [ "$S2_MSG" = "$E1_MSG_3" ]; }; then
    reason+="erreur concurrente sans contention (incohérent); "
  fi
  [ -n "$reason" ] && verdict=FAIL
  record "$verdict" "$kind" "$c" "$(printf '%-4s E1 %-30s premier=%s(%s) contention=%s | S1 %s | S2 %s | Z=%s %s' \
    "$verdict" "$name [$mode]" "$first" "$end1" "$c" "$r1" "$r2" "$final" "$reason")"
}

# G6 : $1 nom, $2 premier (1 = ADM_A, 2 = ADM_A2), $3 délai du second, $4 maintien du premier, $5 det|var
la_scenario() {
  local name=$1 first=$2 d2=$3 hold=$4 kind=$5
  reset_admins
  local before; before=$(snapshot "$ADM_A" "$ADM_A2") || die "snapshot avant (G6 $name)"
  check_snapshot "avant, G6 $name" "$SNAP_G6" "$before"
  local s1 s2
  if [ "$first" = 1 ]; then s1=$ADM_A; s2=$ADM_A2; else s1=$ADM_A2; s2=$ADM_A; fi
  session "$name-1" "$s1" 0 "$hold" commit "perform public.attach_member('$s1'::uuid, 'user', null, null);" > "$R1" &
  session "$name-2" "$s2" "$d2" 0 commit "perform public.attach_member('$s2'::uuid, 'user', null, null);" > "$R2" &
  wait
  local r1 r2; r1=$(cat "$R1"); r2=$(cat "$R2")
  parse S1 "$r1"; parse S2 "$r2"
  local admins; admins=$(active_admins_a) || die "lecture des admins"
  local roles; roles=$(echo "select (select role from public.profiles where id = '$s1') || '/' || (select role from public.profiles where id = '$s2');" | q) || die "lecture des rôles"
  local after; after=$(snapshot "$ADM_A" "$ADM_A2") || die "snapshot après (G6 $name)"
  check_snapshot "après, G6 $name" "$SNAP_G6" "$after"
  local winners=0 reason="" verdict=PASS c=0 expected_roles=""
  [ "$S1_STATUS" = OK ] && winners=$((winners + 1))
  [ "$S2_STATUS" = OK ] && winners=$((winners + 1))
  [ "$winners" -eq 1 ] || reason+="succès=$winners; "
  if [ "$S1_STATUS" = OK ]; then expected_roles="user/admin"; elif [ "$S2_STATUS" = OK ]; then expected_roles="admin/user"; fi
  for s in S1 S2; do
    local st="${s}_STATUS" stt="${s}_STATE" msg="${s}_MSG"
    [ "${!st}" = NONE ] && reason+="$s sans résultat; "
    if [ "${!st}" = ERR ] && { [ "${!stt}" != P0001 ] || [ "${!msg}" != "forbidden: last active admin" ]; }; then
      reason+="$s échec non explicite (${!stt} ${!msg}); "
    fi
  done
  [ "$admins" = "1" ] || reason+="admins actifs restants=$admins (attendu 1); "
  [ "$roles" = "$expected_roles" ] || reason+="rôles=$roles attendu=$expected_roles; "
  [ "$before" = "$after" ] || reason+="autres profils modifiés; "
  contended && c=1
  if [ "$kind" = det ] && [ "$c" = 0 ]; then reason+="aucune contention mesurée; "; fi
  [ -n "$reason" ] && verdict=FAIL
  record "$verdict" "$kind" "$c" "$(printf '%-4s G6 %-30s premier=ADM_A%s contention=%s | S1 %s | S2 %s | admins actifs=%s rôles=%s %s' \
    "$verdict" "$name" "$first" "$c" "$r1" "$r2" "$admins" "$roles" "$reason")"
  reset_admins
}

log "== E1 : scénarios déterministes (le premier garde sa transaction ouverte 2 s)"
e1_scenario s1-A-puis-B profile   A 0.5 2 commit   det
e1_scenario s2-B-puis-A profile   B 0.5 2 commit   det
e1_scenario s3-A-puis-B noprofile A 0.5 2 commit   det
e1_scenario s4-B-puis-A noprofile B 0.5 2 commit   det
e1_scenario s5-A-annule profile   A 0.5 2 rollback det
e1_scenario s6-B-annule noprofile B 0.5 2 rollback det

log "== E1 : timing variable ($ITER itérations, ordre et mode alternés)"
delays=(0 0.02 0.05 0.1 0.2 0.3)
for i in $(seq 1 "$ITER"); do
  mode=profile; [ $((i % 2)) -eq 0 ] && mode=noprofile
  first=A; [ $(((i / 2) % 2)) -eq 1 ] && first=B
  d=${delays[$((i % ${#delays[@]}))]}
  e1_scenario "v$i-delai$d" "$mode" "$first" "$d" 0.4 commit var
done

log "== E1 : stress, départs simultanés sur compte sans profil ($STRESS itérations)"
for i in $(seq 1 "$STRESS"); do
  first=A; [ $((i % 2)) -eq 0 ] && first=B
  e1_scenario "x$i-simultane" noprofile "$first" 0 0.1 commit var
done

log "== G6 : retrait concurrent du dernier admin (déterministe puis $LA_ITER itérations variables)"
la_scenario la1-A-puis-A2 1 0.5 2 det
la_scenario la2-A2-puis-A 2 0.5 2 det
la_delays=(0 0.02 0.05 0.1 0.2)
for i in $(seq 1 "$LA_ITER"); do
  first=1; [ $((i % 2)) -eq 0 ] && first=2
  d=${la_delays[$((i % ${#la_delays[@]}))]}
  la_scenario "lv$i-delai$d" "$first" "$d" 0.4 var
done

# --- Assertions globales -----------------------------------------------------
pct=0
[ "$VAR_TOTAL" -gt 0 ] && pct=$((VAR_CONTENDED * 100 / VAR_TOTAL))
log "== Contention des scénarios variables : $VAR_CONTENDED/$VAR_TOTAL ($pct %), minimum exigé $MIN_CONTENDED_PCT %"
if [ "$VAR_TOTAL" -gt 0 ] && [ "$pct" -lt "$MIN_CONTENDED_PCT" ]; then
  log "FAIL contention insuffisante : les scénarios variables n'exercent pas assez de courses réelles"
  FAIL=$((FAIL + 1))
fi
for k in "$E1_MSG_1" "$E1_MSG_2" "$E1_MSG_3"; do
  log "   perdants E1 « $k » : ${LOSER_PATH["$k"]:-0}"
done
log "== Résultat : $PASS PASS / $FAIL FAIL"
if [ "$FAIL" -eq 0 ]; then exit 0; else exit 1; fi
