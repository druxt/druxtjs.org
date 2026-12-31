#!/usr/bin/env bash
# Guards lagoon/post-rollout.sh, which begins by dropping a database.
#
# The rollout is run against a stub `drush` that records what it was asked
# to do instead of doing it, so every branch can be exercised here with no
# database, no network and no Lagoon.
#
# Every case is asserted in both directions. "Production was not synced" is
# only meaningful beside a case where a sync did happen, or the assertion
# would pass against a script that syncs nothing at all.

set -uo pipefail

cd "$(dirname "$0")/.."

readonly ROLLOUT="$PWD/lagoon/post-rollout.sh"

pass=0
fail=0

ok() {
  printf '[ OK ] %s\n' "$1"
  pass=$((pass + 1))
}

no() {
  printf '[FAIL] %s\n' "$1"
  fail=$((fail + 1))
}

scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT

# A fake application tree: the rollout finds its root from its own path, and
# prepends drupal/vendor/bin to PATH, which is where the stub drush goes.
#
# bootstrap=yes|no decides whether `drush status` reports an installed site.
build_app() {
  local bootstrap="$1" sessions="${2:-0}" tokens="${3:-0}"
  local app="$scratch/app-$RANDOM"
  mkdir -p "$app/lagoon" "$app/drupal/vendor/bin"
  cp "$ROLLOUT" "$app/lagoon/post-rollout.sh"

  # Keys already in place: generating them is a real drush call this stub
  # cannot make, and the rollout would then stop on the chmod that follows.
  mkdir -p "$app/drupal/web/sites/default/files/private/oauth"
  printf 'key' > "$app/drupal/web/sites/default/files/private/oauth/private.key"
  printf 'key' > "$app/drupal/web/sites/default/files/private/oauth/public.key"

  cat > "$app/drupal/vendor/bin/drush" <<EOF
#!/usr/bin/env bash
printf 'drush %s\n' "\$*" >> "$app/calls.log"
case "\$*" in
  *"sql:sync"*)
    [ -e "$app/drupal/web/sites/default/files/private/.replacing-database" ] && echo "marker present during sync" >> "$app/calls.log"
    if [ -n "\${STUB_SYNC_SLOW:-}" ]; then
      sleep "\${STUB_SYNC_SLOW}"
      # How old the marker is by the end of a slow copy: the guard opens on
      # this number, so the test reads what the guard would read.
      marker="$app/drupal/web/sites/default/files/private/.replacing-database"
      [ -e "\$marker" ] && expr "\$(date +%s)" - "\$(date -r "\$marker" +%s)" > "$app/marker-age.log"
    fi
    [ "\${STUB_SYNC_FAILS:-}" = "1" ] && exit 1 ;;
  *"status --field=bootstrap"*)
    [ "\${STUB_STATUS_FAILS:-}" = "1" ] && exit 1
    [ "$bootstrap" = "yes" ] && echo "Successful" ;;
  *"SELECT COUNT(*) FROM sessions"*) echo "$sessions" ;;
  *"SELECT COUNT(*) FROM oauth2_token"*) echo "$tokens" ;;
  *"mail LIKE"*)
    # The file the addresses are written into, as the shell opened it: this
    # process's own stdout, not that of the substitution below.
    echo "kept file mode \$(stat -L -c %a /proc/\$\$/fd/1 2>/dev/null)" >> "$app/calls.log"
    [ "\${STUB_MAIL_FAILS:-}" = "1" ] && exit 1
    [ -n "\${STUB_KEPT_ADDRESSES:-}" ] && printf '%b\n' "\${STUB_KEPT_ADDRESSES}" ;;
  *"php:eval"*)
    [ "\${STUB_EVAL_FAILS:-}" = "1" ] && exit 1
    if [ "\${STUB_NO_SUCH_USER:-}" = "1" ]; then printf 'no-account'; else printf 'login-restored'; fi ;;
  "deploy --yes") [ "\${STUB_DEPLOY_FAILS:-}" = "1" ] && exit 1 ;;
  *"state:set druxt_docs.failed_revision"*) [ "\${STUB_RECORD_FAILS:-}" = "1" ] && exit 1 ;;
esac
exit 0
EOF
  chmod +x "$app/drupal/vendor/bin/drush"

  printf '%s' "$app"
}

run_rollout() {
  local app="$1"
  shift
  (cd "$app" && env "$@" PATH="$app/drupal/vendor/bin:$PATH" timeout 60 sh "$app/lagoon/post-rollout.sh" 2>&1)
}

called() {
  grep -qF "$2" "$1/calls.log" 2>/dev/null
}

# --------------------------------------------------------------------------
# Production is never a sync target, and the environment has to say what it
# is before anything is dropped.
# --------------------------------------------------------------------------

app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main)"
if called "$app" "sql:sync"; then
  no "production by type and name: a sync was attempted"
  printf '%s\n' "$output" | sed 's/^/       /'
else
  ok "production by type and name: nothing was synced"
fi

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=staging > /dev/null
if called "$app" "sql:sync"; then
  no "production by type alone: a sync was attempted"
else
  ok "production by type alone: nothing was synced"
fi

# A sync is only one way to lose production's data. The update-only path must
# not drop, truncate, sanitise or re-key it either, and it must still deploy.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main > /dev/null
for destructive in "sql:drop" "sql:sanitize" "TRUNCATE TABLE" "state:set system.private_key" "state:delete system.cron_key"; do
  if called "$app" "$destructive"; then
    no "production: ran ${destructive}"
  else
    ok "production: never ran ${destructive}"
  fi
done
if called "$app" "deploy"; then
  ok "production: still took the update path"
else
  no "production: did not deploy"
fi

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=main > /dev/null
if called "$app" "sql:sync"; then
  no "an environment named main: a sync was attempted"
else
  ok "an environment named main: nothing was synced, whatever its type says"
fi

app="$(build_app yes)"
output="$(run_rollout "$app")"
if called "$app" "sql:sync"; then
  no "an environment that says nothing: a sync was attempted"
elif printf '%s' "$output" | grep -q "does not say what it is"; then
  ok "an environment that says nothing: refused, and said why"
else
  no "an environment that says nothing: refused without saying why"
fi

# The negative control. Without this, every assertion above passes against a
# script that never syncs anything.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
if called "$app" "sql:sync @lagoon.druxtjs-org-main @self"; then
  ok "negative control: a feature environment does sync from production"
else
  no "negative control: a feature environment did not sync, so the refusals above prove nothing"
  cat "$app/calls.log" 2>/dev/null | sed 's/^/       /'
fi

# --------------------------------------------------------------------------
# A copy of production is sanitised before the environment is usable.
# --------------------------------------------------------------------------

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
for expected in "sql:sanitize" "TRUNCATE TABLE sessions" "TRUNCATE TABLE oauth2_token" "TRUNCATE TABLE watchdog" "UPDATE consumer_field_data" "DELETE FROM consumer__preview_targets"; do
  if called "$app" "$expected"; then
    ok "sanitised: ${expected}"
  else
    no "not sanitised: ${expected}"
  fi
done

# A sanitiser that did nothing must stop the rollout rather than leave
# production credentials in a non-production environment.
app="$(build_app yes 12)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x)"
status=$?
if [ "$status" -eq 0 ]; then
  no "sanitisation that left sessions behind: the rollout continued"
elif printf '%s' "$output" | grep -q "refusing to leave this environment usable"; then
  ok "sanitisation that left sessions behind: the rollout stopped, and said why"
else
  no "sanitisation that left sessions behind: stopped without saying why"
fi

# The same proof for the tokens, because clearing one table and failing the
# other is exactly what a single check cannot tell from success.
app="$(build_app yes 0 7)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x)"
status=$?
if [ "$status" -eq 0 ]; then
  no "sanitisation that left OAuth tokens behind: the rollout continued"
elif printf '%s' "$output" | grep -q "did not clear the oauth2_token table"; then
  ok "sanitisation that left OAuth tokens behind: the rollout stopped, and named the table"
else
  no "sanitisation that left OAuth tokens behind: stopped without naming the table"
fi

# The control for both: a copy with neither left behind runs to the end.
app="$(build_app yes 0 0)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
status=$?
if [ "$status" -eq 0 ]; then
  ok "a sanitised copy: the rollout carried on"
else
  no "a sanitised copy: the rollout stopped anyway"
fi

# Production's private key signs its CSRF tokens; a copy that keeps it hands
# every environment production's signing secret.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
if called "$app" "state:set system.private_key"; then
  ok "the private key is replaced, so production's does not survive the copy"
else
  no "the private key survived the copy"
fi
if called "$app" "state:delete system.cron_key"; then
  ok "the cron key is dropped with it"
else
  no "the cron key survived the copy"
fi

# Production keeps its own keys: the sanitise never runs there.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main > /dev/null
if called "$app" "state:set system.private_key"; then
  no "production: its private key was replaced"
else
  ok "production: its private key was left alone"
fi

# --------------------------------------------------------------------------
# An environment with nothing to copy or keep is installed, not seeded.
# --------------------------------------------------------------------------

app="$(build_app no)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
if called "$app" "site:install --existing-config"; then
  ok "no database to start from: installed from the committed configuration"
else
  no "no database to start from: nothing installed the site"
fi

app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x DOCS_SKIP_SYNC=1)"
if called "$app" "sql:sync" || called "$app" "rsync"; then
  no "DOCS_SKIP_SYNC=1: synced anyway"
elif printf '%s' "$output" | grep -q "keeping the database this environment already has"; then
  ok "DOCS_SKIP_SYNC=1: kept the existing database, and said why"
else
  no "DOCS_SKIP_SYNC=1: skipped the sync without saying why"
fi

# A staging environment copies production once. With a database in place it
# keeps it, whatever the branch's name looks like once Lagoon has flattened
# it; without one it takes the copy like any other environment.
app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=staging-release LAGOON_GIT_BRANCH=staging/release)"
if called "$app" "sql:sync" || called "$app" "rsync"; then
  no "staging with a database: replaced it"
elif printf '%s' "$output" | grep -q "staging environment keeps the database"; then
  ok "staging with a database: kept it, and said why"
else
  no "staging with a database: skipped the sync without saying why"
fi
if called "$app" "deploy --yes"; then
  ok "staging with a database: still updated the site"
else
  no "staging with a database: did not update the site"
fi

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=staging-release > /dev/null
if called "$app" "sql:sync" || called "$app" "rsync"; then
  no "staging named only by its environment: replaced the database"
else
  ok "staging named only by its environment: kept the database"
fi

app="$(build_app no)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=staging-release LAGOON_GIT_BRANCH=staging/release > /dev/null
if called "$app" "sql:sync" || called "$app" "rsync"; then
  ok "staging without a database: took the copy of production"
else
  no "staging without a database: had nothing and copied nothing"
fi

# When drush cannot say whether staging has a database, nothing is dropped.
app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=staging-release LAGOON_GIT_BRANCH=staging/release STUB_STATUS_FAILS=1)"
if called "$app" "sql:sync" || called "$app" "rsync"; then
  no "staging with an unreadable database: replaced it"
elif printf '%s' "$output" | grep -q "refusing to replace what may be there"; then
  ok "staging with an unreadable database: stopped, and said why"
else
  no "staging with an unreadable database: went on without saying why"
fi
if called "$app" "deploy --yes"; then
  no "staging with an unreadable database: ran the deploy anyway"
else
  ok "staging with an unreadable database: ran nothing further"
fi

# A release branch is a staging site for the release: it keeps its database too.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=release-0-11-0 LAGOON_GIT_BRANCH=release/0.11.0 > /dev/null
if called "$app" "sql:sync" || called "$app" "rsync"; then
  no "a release branch with a database: replaced it"
else
  ok "a release branch with a database: kept it"
fi

# A branch that only resembles a staging one is synced like any other.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-staging-page LAGOON_GIT_BRANCH=feature/staging-page > /dev/null
if called "$app" "sql:sync" || called "$app" "rsync"; then
  ok "a feature branch about staging: synced like any other"
else
  no "a feature branch about staging: kept its database as if it were staging"
fi

# Production's scheduled dump is preferred over reading its live database.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
if called "$app" "rsync"; then
  ok "tries production's scheduled dump before its live database"
else
  no "went straight to the live database without trying the scheduled dump"
fi

# Production's public files come with its database, after it and before the
# sanitise; its private files and Drupal's derived directories do not.
files_line=$(grep -n 'rsync -y .*:%files/ .*sites/default/files/' "$app/calls.log" | head -1 | cut -d: -f1)
database_line=$(grep -n 'sql:query --file=\|sql:sync' "$app/calls.log" | head -1 | cut -d: -f1)
sanitise_line=$(grep -n 'sql:sanitize' "$app/calls.log" | head -1 | cut -d: -f1)
if [ -n "$files_line" ] && [ -n "$database_line" ] && [ "$files_line" -gt "$database_line" ]; then
  ok "copies production's public files after its database"
else
  no "left production's public files behind, or copied them before the database (files ${files_line:-none}, database ${database_line:-none})"
fi
if [ -n "$files_line" ] && [ -n "$sanitise_line" ] && [ "$files_line" -lt "$sanitise_line" ]; then
  ok "copies the files before the sanitise, inside the same window"
else
  no "copied the files outside the replacing window (files ${files_line:-none}, sanitise ${sanitise_line:-none})"
fi
files_call=$(grep 'rsync -y .*:%files/ ' "$app/calls.log" | head -1)
if printf '%s' "$files_call" | grep -q -- '--exclude=/private'; then
  ok "leaves production's private files where they are"
else
  no "copied production's private files: keys, dumps and markers"
fi
if printf '%s' "$files_call" | grep -q -- '--exclude=/php .*--exclude=/css .*--exclude=/js .*--exclude=/styles'; then
  ok "leaves Drupal's derived directories for it to make again"
else
  no "copied Drupal's derived directories"
fi

# --------------------------------------------------------------------------
# The deployed revision is recorded last, and only when there is one.
# --------------------------------------------------------------------------

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main LAGOON_GIT_SHA=abc123 > /dev/null
if called "$app" "state:set druxt_docs.deployed_revision abc123"; then
  ok "records the revision it deployed"
else
  no "did not record the revision it deployed"
fi
if [ "$(grep -n 'state:set druxt_docs.deployed_revision' "$app/calls.log" | cut -d: -f1)" = "$(wc -l < "$app/calls.log")" ]; then
  ok "records it last, after the updates it is claiming"
else
  no "recorded the revision before the rollout had finished"
fi

app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main)"
if called "$app" "state:set druxt_docs.deployed_revision"; then
  no "recorded a revision when the environment has none"
else
  ok "no revision to record: left it unset, and said so"
fi

# --------------------------------------------------------------------------
# A rollout that fails says so, so the frontend stops waiting for a revision
# that will never be recorded. The rollout still fails.
# --------------------------------------------------------------------------

app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main LAGOON_GIT_SHA=abc123 STUB_DEPLOY_FAILS=1)"
status=$?
if called "$app" 'state:set druxt_docs.failed_revision {"revision":"abc123","at":'; then
  ok "a failed deploy: recorded the revision it failed on, with the time"
else
  no "a failed deploy: did not record the failure"
  printf '%s\n' "$output" | sed 's/^/       /'
fi
if called "$app" "state:set druxt_docs.deployed_revision"; then
  no "a failed deploy: claimed the revision anyway"
else
  ok "a failed deploy: left the deployed revision alone"
fi
if [ "$status" -ne 0 ]; then
  ok "a failed deploy: the rollout still failed"
else
  no "a failed deploy: the rollout reported success"
fi

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main LAGOON_GIT_SHA=abc123 > /dev/null
if called "$app" "druxt_docs.failed_revision"; then
  no "a clean rollout: recorded a failure"
else
  ok "a clean rollout: recorded no failure"
fi

app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main LAGOON_GIT_SHA=abc123 STUB_DEPLOY_FAILS=1 STUB_RECORD_FAILS=1)"
status=$?
if [ "$status" -ne 0 ] && printf '%s' "$output" | grep -q "Could not record the failure"; then
  ok "a failure it cannot record: said so, and still failed"
else
  no "a failure it cannot record: status $status"
  printf '%s\n' "$output" | sed 's/^/       /'
fi

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main STUB_DEPLOY_FAILS=1 > /dev/null
if called "$app" "druxt_docs.failed_revision"; then
  no "a failure with no revision: recorded one anyway"
else
  ok "a failure with no revision: had nothing to record"
fi

# --------------------------------------------------------------------------
# Drupal refuses web requests while its database is replaced, so nothing
# writes into a half-copied database, and the copy leaves out what a
# request would write.
# --------------------------------------------------------------------------

marker_of() { printf '%s/drupal/web/sites/default/files/private/.replacing-database' "$1"; }

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
if called "$app" "marker present during sync"; then
  ok "replacing the database: the site refuses requests during the sync"
else
  no "replacing the database: the site was open to requests during the sync"
fi
if [ -e "$(marker_of "$app")" ]; then
  no "replacing the database: still refusing requests after the rollout"
else
  ok "replacing the database: open again once the rollout is done"
fi

# The guard reads the marker's age, so a copy that outlives the guard's
# window has to keep saying it is still going. Under the rule this replaced,
# an hour-long copy ended with the site open and the database half-replaced.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_REPLACING_HEARTBEAT=1 STUB_SYNC_SLOW=3 STUB_MARKER_AGE=1 > /dev/null
if [ -s "$app/marker-age.log" ] && [ "$(cat "$app/marker-age.log")" -le 2 ]; then
  ok "a copy that outlasts the guard: the marker was still being touched"
else
  no "a copy that outlasts the guard: the marker went stale after $(cat "$app/marker-age.log" 2>/dev/null) seconds"
fi
if [ -e "$(marker_of "$app")" ]; then
  no "a copy that outlasts the guard: a leftover heartbeat put the marker back"
else
  ok "a copy that outlasts the guard: the heartbeat stopped with the rollout"
fi

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x STUB_SYNC_FAILS=1 > /dev/null
if [ -e "$(marker_of "$app")" ]; then
  no "a failed sync: left the site refusing requests"
else
  ok "a failed sync: the site is open again, to show what failed"
fi

# The negative control: an environment that keeps its database never closes.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x DOCS_SKIP_SYNC=1 > /dev/null
if [ -e "$(marker_of "$app")" ] || called "$app" "marker present"; then
  no "no sync: the site refused requests anyway"
else
  ok "no sync: the site never refused requests"
fi

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
sync_line="$(grep 'sql:sync' "$app/calls.log")"
# The list as the sync was given it, one table per line, compared exactly.
structure="$(printf '%s' "$sync_line" | sed -n 's/.*--structure-tables-list=\([^ ]*\).*/\1/p' | tr ',' '\n')"
for table in 'cache' 'cache_*' 'cachetags' 'sessions' 'watchdog'; do
  if printf '%s\n' "$structure" | grep -qxF -- "$table"; then
    ok "copied as structure only: ${table}"
  else
    no "copied with its rows: ${table}"
  fi
done

# --------------------------------------------------------------------------
# The frontend's consumer is set up after the updates, on every rollout,
# copied database or installed site alike.
# --------------------------------------------------------------------------

line_of() { grep -n -F -- "$2" "$1/calls.log" | head -1 | cut -d: -f1; }

for bootstrap in yes no; do
  app="$(build_app "$bootstrap")"
  run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
  step="$( [ "$bootstrap" = yes ] && echo deploy || echo site:install )"
  client="$(line_of "$app" 'druxtjsorg:oauth-client')"
  update="$(line_of "$app" "$step")"
  if [ -n "$client" ] && [ -n "$update" ] && [ "$client" -gt "$update" ]; then
    ok "sets up the sign-in consumer after ${step}"
  else
    no "did not set up the sign-in consumer after ${step} (client line: ${client:-none}, ${step} line: ${update:-none})"
  fi
  # After the update too, which imports the registrar's role and scope, and
  # after the sanitise, whose placeholder secret it replaces.
  registrar="$(line_of "$app" 'druxtjsorg:preview-registrar')"
  if [ -n "$registrar" ] && [ -n "$update" ] && [ "$registrar" -gt "$update" ]; then
    ok "sets up the preview registration consumer after ${step}"
  else
    no "did not set up the preview registration consumer after ${step} (registrar line: ${registrar:-none}, ${step} line: ${update:-none})"
  fi
done

# --------------------------------------------------------------------------
# A maintainer keeps their address and their password through the sanitise.
# Without this, every rollout hands back an environment nobody can sign in
# to, and an account named user+2@localhost.
# --------------------------------------------------------------------------

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  STUB_KEPT_ADDRESSES='2\tmaintainer@druxtjs.org' > /dev/null
if called "$app" "UPDATE users_field_data SET mail = 'maintainer@druxtjs.org', init = 'maintainer@druxtjs.org' WHERE uid = 2;"; then
  ok "a maintainer's address is written back after the sanitise"
else
  no "a maintainer's address was not written back"
  sed 's/^/       /' "$app/calls.log"
fi

# The negative control: with no maintainer address in the copy, nothing is
# written back, so the assertion above is about the address and not about a
# script that updates rows regardless.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
if called "$app" "UPDATE users_field_data SET mail"; then
  no "no maintainer address: a row was written back anyway"
else
  ok "no maintainer address: nothing was written back"
fi

# A row that is not a plain address is skipped rather than built into SQL.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  STUB_KEPT_ADDRESSES="2\tno'quote@druxtjs.org" > /dev/null
if called "$app" "UPDATE users_field_data SET mail"; then
  no "an address with a quote in it was built into SQL"
else
  ok "an address with a quote in it is skipped"
fi

app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_NAME="A Maintainer" DOCS_MAINTAINER_PASSWORD=not-a-real-password)"
if called "$app" "setPassword" && called "$app" "activate()" &&
  printf '%s' "$output" | grep -q "A Maintainer can sign in again"; then
  ok "the maintainer's password is set again, and the account activated with it"
else
  no "the maintainer's password was not set again"
  sed 's/^/       /' "$app/calls.log"
fi

# The rollout says an account can sign in only when Drupal says it changed
# one. Reading drush's exit status instead would call a broken bootstrap a
# restored login, because drush reports a PHP exit() as its own failure.
app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_NAME="A Maintainer" DOCS_MAINTAINER_PASSWORD=not-a-real-password \
  STUB_NO_SUCH_USER=1)"
if printf '%s' "$output" | grep -q "can sign in again"; then
  no "an account Drupal did not find: the rollout said it can sign in"
else
  ok "an account Drupal did not find: the rollout did not claim a login"
fi

# The password is read from the environment inside Drupal, so it is never in
# a command line that anything else in the container can read.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_NAME="A Maintainer" DOCS_MAINTAINER_PASSWORD=not-a-real-password > /dev/null
if grep -qF "not-a-real-password" "$app/calls.log"; then
  no "the password was passed as an argument"
else
  ok "the password is never passed as an argument"
fi

# A drush that fails for any other reason is reported as a failure, not as
# an account the copy does not have.
app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_NAME="A Maintainer" DOCS_MAINTAINER_PASSWORD=not-a-real-password \
  STUB_EVAL_FAILS=1)"
status=$?
if printf '%s' "$output" | grep -q "could not restore" && [ "$status" -ne 0 ]; then
  ok "a drush that fails another way: the rollout says the login was not restored, and fails"
else
  no "a drush that fails another way: reported as a missing account, or the rollout succeeded (exit $status)"
fi
if printf '%s' "$output" | grep -q "refusing to leave this environment usable"; then
  ok "a drush that fails another way: the rollout refuses to hand over the environment"
else
  no "a drush that fails another way: the rollout was reported green"
fi

# A failed read of the maintainers' addresses stops the rollout before the
# sanitise can take them.
app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x STUB_MAIL_FAILS=1)"
status=$?
if [ "$status" -ne 0 ] && printf '%s' "$output" | grep -q "Could not read the maintainers' addresses" && ! called "$app" "sql:sanitize"; then
  ok "a failed address read: the rollout stops before sanitising"
else
  no "a failed address read: the rollout went on (exit $status)"
fi

# Production addresses are read to be put back, and nothing needs the file
# after that: it must not outlive the rollout.
app="$(build_app yes)"
mkdir -p "$app/tmp"
# Under the usual umask, where a file the shell creates is readable by all.
(umask 022 && run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_DOMAIN=example.com STUB_KEPT_ADDRESSES='2\tsomeone@example.com' TMPDIR="$app/tmp") > /dev/null
# The address was read and put back, so the file existed; now it must be gone.
if ! called "$app" "someone@example.com"; then
  no "the kept address was never restored, so the file check proves nothing"
elif [ -n "$(ls -A "$app/tmp")" ]; then
  no "the kept addresses file outlived the rollout"
else
  ok "the kept addresses file does not outlive the rollout"
fi
# Written while the file still holds production's addresses, so only the
# rollout's own user may read it.
if called "$app" "kept file mode 600"; then
  ok "the kept addresses file is private while it holds addresses"
else
  no "the kept addresses file was readable beyond the rollout's user ($(grep 'kept file mode' "$app/calls.log"))"
fi

# The domain decides a SQL predicate, so a value that is not a hostname is
# refused rather than interpolated.
app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_DOMAIN="x' OR 1=1 -- " STUB_KEPT_ADDRESSES='2\tsomeone@example.com')"
if called "$app" "OR 1=1"; then
  no "a domain that is not a hostname: it reached the query"
elif printf '%s' "$output" | grep -q "not a hostname"; then
  ok "a domain that is not a hostname: no address is kept, and it says why"
else
  no "a domain that is not a hostname: nothing was kept, and nothing said why"
fi

# The negative control for the check above: a hostname is used.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_DOMAIN="example.org" STUB_KEPT_ADDRESSES='2\tsomeone@example.org' > /dev/null
if called "$app" "mail LIKE '%@example.org'"; then
  ok "a hostname: it is the domain the query asks for"
else
  no "a hostname: the query did not ask for it"
  sed 's/^/       /' "$app/calls.log"
fi

app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x > /dev/null
if called "$app" "setPassword"; then
  no "no maintainer configured: a password was set anyway"
else
  ok "no maintainer configured: no password was set"
fi

# A name without a password says so rather than setting an empty one.
app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_NAME="A Maintainer")"
if called "$app" "setPassword"; then
  no "a name without a password: a password was set"
elif printf '%s' "$output" | grep -q "without DOCS_MAINTAINER_PASSWORD"; then
  ok "a name without a password: nothing was set, and it said why"
else
  no "a name without a password: nothing was set, and nothing said why"
fi

# An account the copy does not have is not a reason to fail the rollout.
app="$(build_app yes)"
output="$(run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_NAME="A Maintainer" DOCS_MAINTAINER_PASSWORD=not-a-real-password \
  STUB_NO_SUCH_USER=1)"
status=$?
if [ "$status" -ne 0 ]; then
  no "an account that is not in the copy: the rollout failed"
elif printf '%s' "$output" | grep -q "nothing to restore"; then
  ok "an account that is not in the copy: the rollout carried on, and said so"
else
  no "an account that is not in the copy: the rollout carried on without saying so"
fi

# Nothing is restored into a copy that was not sanitised: a sanitise that
# left the sessions behind stops the rollout before this point.
app="$(build_app yes 12)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=development LAGOON_ENVIRONMENT=feature-x \
  DOCS_MAINTAINER_NAME="A Maintainer" DOCS_MAINTAINER_PASSWORD=not-a-real-password \
  STUB_KEPT_ADDRESSES='2\tmaintainer@druxtjs.org' > /dev/null
if called "$app" "setPassword" || called "$app" "UPDATE users_field_data SET mail"; then
  no "a failed sanitisation: an address or a password was restored anyway"
else
  ok "a failed sanitisation: nothing was restored"
fi

# Production is never sanitised, so it is never restored either, however the
# variables are set.
app="$(build_app yes)"
run_rollout "$app" LAGOON_ENVIRONMENT_TYPE=production LAGOON_ENVIRONMENT=main \
  DOCS_MAINTAINER_NAME="A Maintainer" DOCS_MAINTAINER_PASSWORD=not-a-real-password \
  STUB_KEPT_ADDRESSES='2\tmaintainer@druxtjs.org' > /dev/null
if called "$app" "setPassword" || called "$app" "UPDATE users_field_data SET mail"; then
  no "production: an account was rewritten"
else
  ok "production: no account was touched"
fi

printf '\n%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
