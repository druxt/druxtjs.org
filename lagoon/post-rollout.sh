#!/bin/sh
# After each rollout: bring this environment's database to the branch it is
# deploying, and record what it deployed.
#
# The documentation lives in production's database. A non-production
# environment therefore starts from a sanitised copy of it, and the branch's
# updates and configuration are applied on top, so it holds real content on
# new code before anything reads it.
#
# An environment with no database to copy or keep is installed from the
# committed configuration and starts empty.
#
# DOCS_SKIP_SYNC=1 turns the sync off for an environment that wants to keep
# the database it has. A staging environment, one built from a `staging/` or
# a `release/` branch, takes its copy on its first rollout and keeps it from
# then on: it holds a workspace deployed to it for review, or a release under
# review, which a fresh copy would lose.
#
# Production syncs from nothing. It is the source.
set -eu

app=$(cd "$(dirname "$0")/.." && pwd)
export PATH="$app/drupal/vendor/bin:$PATH"
cd "$app/drupal"

environment_type="${LAGOON_ENVIRONMENT_TYPE:-}"
environment_name="${LAGOON_ENVIRONMENT:-}"
branch_name="${LAGOON_GIT_BRANCH:-}"
production_alias="@lagoon.druxtjs-org-main"

# Copied without their rows: what a request writes, and what production's
# visitors leave behind. Drupal rebuilds the caches, and the rest is no one
# else's to hold.
volatile_tables="cache,cache_*,cachetags,semaphore,sessions,watchdog,flood,key_value_expire,oauth2_token,oauth2_token__scopes,admin_audit_trail"

# While this exists Drupal answers every web request with a 503
# (settings.replacing.php). A request that bootstraps Drupal against a
# half-copied database writes into it, and the copy then collides with its
# own rows.
replacing="$app/drupal/web/sites/default/files/private/.replacing-database"

# How often the marker says the rollout is still going, and the pid of the
# process saying it. The guard ignores a marker that has stopped being
# touched, so this has to be well inside the guard's window, which is a
# minute. Shortened by the guardrail tests, which cannot wait that long.
heartbeat_interval="${DOCS_REPLACING_HEARTBEAT:-15}"
heartbeat=""

# Set once the marker and its heartbeat exist, and once the file of kept
# addresses does. One exit trap cleans up both and reports a failure, since
# a second `trap ... EXIT` replaces the first.
replacing_started=""
kept_addresses=""

stop_replacing() {
  [ -n "$replacing_started" ] || return 0
  # Waited for, not just signalled: a touch that lands after the marker is
  # removed would put it back, and the site would refuse requests until
  # something noticed.
  kill "$heartbeat" 2>/dev/null || :
  wait "$heartbeat" 2>/dev/null || :
  rm -f "$replacing"
}

# The frontend waits for this rollout to record its revision before it
# builds, and a rollout that stops early never does. Without this it waits
# out its whole bound, behind a 503, before building anyway. So a failure
# is recorded with the time it happened, and the frontend builds at once
# against the database as it is.
#
# Best effort: a rollout that failed because Drupal can't bootstrap can't
# record this either, and the frontend's bound still applies then.
record_failure() {
  case "${LAGOON_GIT_SHA:-}" in
    "" | *[!0-9a-f]*) return 0 ;;
  esac
  echo "This rollout failed. Recording that, so the frontend builds now instead of waiting for ${LAGOON_GIT_SHA}."
  drush state:set druxt_docs.failed_revision "{\"revision\":\"${LAGOON_GIT_SHA}\",\"at\":$(date +%s)}" --input-format=json --yes ||
    echo "Could not record the failure. The frontend builds once its wait runs out."
}

# Each step is allowed to fail: `set -e` would otherwise abandon the trap
# on the status a killed child returns, and leave the marker behind with
# the site refusing every request. The rollout's own status is kept.
on_exit() {
  status=$?
  set +e
  stop_replacing
  [ -z "$kept_addresses" ] || rm -f "$kept_addresses"
  [ "$status" -eq 0 ] || record_failure
  exit "$status"
}
trap on_exit EXIT

# Two independent tests, because what follows begins by dropping a database.
# An environment that cannot say what it is does not get synced: the answer
# to "is this production?" must be a clear no, not an absent yes.
is_production() {
  [ "$environment_type" = "production" ] || [ "$environment_name" = "main" ]
}

# Read from the branch, which Lagoon passes whole; the environment's name is
# the branch with its slash replaced, so it is the fallback, not the source.
is_staging() {
  case "$branch_name" in
    staging/?* | release/?*) return 0 ;;
    "") case "$environment_name" in staging-?* | release-?*) return 0 ;; esac ;;
  esac
  return 1
}

# installed, empty or unknown: drush could not say. A staging environment
# must not take "unknown" for "empty", since the copy begins by dropping
# what is there.
database_state() {
  if ! bootstrap="$(drush status --field=bootstrap 2>/dev/null)"; then
    echo unknown
  elif printf '%s' "$bootstrap" | grep -q Successful; then
    echo installed
  else
    echo empty
  fi
}

has_database() {
  [ "$(database_state)" = installed ]
}

may_sync() {
  if [ "${DOCS_SKIP_SYNC:-}" = "1" ]; then
    echo "DOCS_SKIP_SYNC is set; keeping the database this environment already has."
    return 1
  fi
  if is_staging; then
    case "$(database_state)" in
      installed)
        echo "A staging environment keeps the database it already has; a review in progress would be lost with it."
        return 1 ;;
      unknown)
        echo "Could not tell whether this staging environment has a database; refusing to replace what may be there."
        exit 1 ;;
    esac
  fi
  if [ -z "$environment_type" ] && [ -z "$environment_name" ]; then
    echo "This environment does not say what it is, so it will not be synced."
    return 1
  fi
  if is_production; then
    return 1
  fi
  return 0
}

# Production writes a dump on a schedule for exactly this. Copying that file
# costs production a read of a file; running `sql:sync` costs it a full
# mysqldump of the live database, per rollout, per environment. So the file
# is tried first and the live sync is the fallback.
load_from_production() {
  mkdir -p "$(dirname "$replacing")"
  : > "$replacing"
  # The guard reads the marker's age, so the marker says "still going" every
  # few seconds for as long as this runs. A copy that takes longer than the
  # guard's patience would otherwise let requests in against a database that
  # is still half-replaced, which is the thing the marker exists to prevent.
  while : ; do
    sleep "$heartbeat_interval"
    touch "$replacing" 2>/dev/null || exit 0
  done &
  heartbeat=$!
  # The exit trap stops the heartbeat and removes the marker from here on.
  replacing_started=1

  dump="/tmp/production.sql.gz"
  rm -f "$dump" "${dump%.gz}"

  if drush rsync -y "${production_alias}:%files/private/environment-dump/latest.sql.gz" "$dump" 2>/dev/null && [ -s "$dump" ]; then
    echo "  using production's scheduled dump."
    gunzip -f "$dump"
    drush sql:drop --yes
    drush sql:query --file="${dump%.gz}"
    rm -f "${dump%.gz}"
    return 0
  fi

  echo "  no scheduled dump to copy; reading the live database instead."
  drush sql:sync "$production_alias" @self --yes --structure-tables-list="$volatile_tables"
}

# The public files the copied content refers to. Images and documents live in
# production's files directory, not its database, so a copy of the one
# without the other shows every image broken. Private files stay each
# environment's own: its keys, the dump and the rollout's markers. Derived
# files are left to Drupal, which makes them again on demand.
copy_files_from_production() {
  echo "Copying production's public files."
  # The output is kept for the failure, which names its cause: an alias that
  # does not resolve, a refused connection or a file that vanished mid-copy.
  # The last is rsync's status 24 and costs one file on a live site, not the
  # copy, so it is reported and taken.
  set +e
  output=$(drush rsync -y "${production_alias}:%files/" "$app/drupal/web/sites/default/files/" -- \
    --exclude=/private --exclude=/php --exclude=/css --exclude=/js --exclude=/styles 2>&1)
  status=$?
  set -e
  case "$status" in
    0) echo "  copied." ;;
    24) echo "  copied, except files that vanished on production while the copy ran:"; printf '%s\n' "$output" | sed 's/^/    /' ;;
    *) echo "  could not copy production's files; images the content refers to may be missing here:"; printf '%s\n' "$output" | sed 's/^/    /' ;;
  esac
}

# The addresses that survive the sanitise: this site's own maintainers, so
# someone editing a non-production environment is the person they are in
# production. Every other address is scrubbed.
maintainer_domain="${DOCS_MAINTAINER_DOMAIN:-druxtjs.org}"
# Production's addresses, briefly. mktemp makes the file private to this user
# and unguessable, and the exit trap removes it however the rollout ends.
kept_addresses="$(mktemp)"

# The domain goes into the query that decides which addresses survive, so
# only a hostname is accepted. A value carrying a quote would rewrite that
# query, and `%@' OR 1=1 -- ` would hand production's whole address book
# back to a non-production environment and print it into the rollout log.
is_hostname() {
  case "$1" in
    '' | *[!a-zA-Z0-9.-]* | .* | *. | -* | *- | *..*) return 1 ;;
    *.*) return 0 ;;
    *) return 1 ;;
  esac
}

# Written back over the sanitised addresses. An address is Drupal's handle
# on a person: it names them in the interface, it is who a mail would go to,
# and a maintainer testing their own site is not user+2@localhost.
restore_addresses() {
  [ -s "$kept_addresses" ] || return 0
  while IFS="$(printf '\t')" read -r uid mail; do
    # The header row a client may print, and anything that is not a plain
    # address, are skipped rather than built into SQL.
    case "$uid" in '' | *[!0-9]*) continue ;; esac
    case "$mail" in '' | *"'"* | *'\'*) continue ;; esac
    drush sql:query "UPDATE users_field_data SET mail = '${mail}', init = '${mail}' WHERE uid = ${uid};"
    echo "  kept the address of uid ${uid}."
  done < "$kept_addresses"
}

# A password the sanitise would otherwise take with it. Every rollout
# replaces this environment's database, so without this a maintainer is
# locked out of their own environment until someone sets a password by hand.
# It comes from a Lagoon variable rather than being generated, so it is the
# same password after every rollout, and it is never printed.
#
# Drupal reads both the name and the password out of the environment rather
# than taking them as arguments: an argument is in the process list for
# anything else in the container to read, and the variables are there
# already. The password and the unblock are one call, so an account cannot
# be reported as usable while it is still blocked.
#
# It says what it did on its own output rather than in an exit status:
# drush reports a PHP `exit()` as its own failure, so a missing account and
# a broken bootstrap would look the same.
restore_maintainer_login() {
  [ -n "${DOCS_MAINTAINER_NAME:-}" ] || return 0
  if [ -z "${DOCS_MAINTAINER_PASSWORD:-}" ]; then
    echo "  DOCS_MAINTAINER_NAME is set without DOCS_MAINTAINER_PASSWORD; the account stays sanitised."
    return 0
  fi
  restored=$(drush php:eval '
    $accounts = \Drupal::entityTypeManager()->getStorage("user")
      ->loadByProperties(["name" => getenv("DOCS_MAINTAINER_NAME")]);
    $account = reset($accounts);
    if (!$account) { print "no-account"; return; }
    $account->setPassword(getenv("DOCS_MAINTAINER_PASSWORD"));
    $account->activate();
    $account->save();
    print "login-restored";
  ' 2>&1 || :)
  case "$restored" in
    *login-restored*) echo "  ${DOCS_MAINTAINER_NAME} can sign in again." ;;
    *no-account*) echo "  no ${DOCS_MAINTAINER_NAME} account in this copy; nothing to restore." ;;
    *)
      # A copy nobody can sign in to is not a usable environment, and the
      # reason is in what drush said, so it is shown rather than dropped.
      echo "  could not restore ${DOCS_MAINTAINER_NAME}'s login; refusing to leave this environment usable."
      printf '%s\n' "$restored" | sed 's/^/    /'
      exit 1 ;;
  esac
}

# Remove what a contributor should never be handed. `sql:sanitize` covers
# the accounts; the rest is what this site carries beyond them. The consumer
# rows stay, because the frontend authenticates against one, but their
# secrets do not survive the copy.
sanitise() {
  echo "Sanitising the copy."

  # Read before sanitising: `sql:sanitize` overwrites every address, and
  # what it replaced is not recoverable afterwards. Emptied, not removed: the
  # file mktemp made is private, and one the redirect created would not be.
  : > "$kept_addresses"
  if is_hostname "$maintainer_domain"; then
    # A failed read would let the sanitise take the addresses it was meant to keep.
    if ! drush sql:query "SELECT uid, mail FROM users_field_data WHERE mail LIKE '%@${maintainer_domain}';" > "$kept_addresses" 2>/dev/null; then
      echo "Could not read the maintainers' addresses; refusing to sanitise them away."
      exit 1
    fi
  else
    echo "  DOCS_MAINTAINER_DOMAIN is not a hostname, so no address is kept."
  fi

  drush sql:sanitize --yes

  for table in sessions oauth2_token oauth2_token__scopes watchdog flood key_value_expire admin_audit_trail; do
    if drush sql:query "TRUNCATE TABLE ${table};"; then
      continue
    fi
    # A table this site does not have is nothing to clear. A table that is
    # there and would not clear is production data left behind, and the two
    # must not read the same: `|| echo "no table"` swallowed both.
    if drush sql:query "SELECT 1 FROM ${table} LIMIT 1;" > /dev/null 2>&1; then
      echo "Could not clear ${table}, and it exists; refusing to leave this environment usable."
      exit 1
    fi
    echo "  no ${table} table to clear."
  done

  drush sql:query "UPDATE consumer_field_data SET secret = CONCAT('sanitised-', client_id);"

  # Production's frontend registered its preview target on the consumer this
  # copy holds. A preview through it would ask production for this
  # environment's unsaved page, which production does not have. This
  # environment's frontend registers its own when it starts.
  drush sql:query "DELETE FROM consumer__preview_targets;"

  # Production's private key signs its CSRF tokens and its HMACs, and
  # `sql:sanitize` does not touch it, so a copy carries production's signing
  # secret into every environment that takes one. The cron key lets anyone
  # holding it run cron over HTTP. Both are replaced rather than cleared,
  # because Drupal expects them to exist.
  # `state:set` rather than `php:eval`: the eval path is how a maintainer's
  # login is restored below, and its output is read, so a second caller
  # sharing it makes one of them misread the other's answer.
  drush state:set system.private_key "$(head -c 55 /dev/urandom | base64 | tr -d '\n')" --yes
  drush state:delete system.cron_key --yes || :

  # Prove it rather than assume it: a sanitiser that silently did nothing
  # would leave production credentials in an environment meant to be safe.
  # Both tables are checked, because clearing one and failing the other is
  # exactly the case a single check cannot tell from success.
  for table in sessions oauth2_token; do
    remaining=$(drush sql:query "SELECT COUNT(*) FROM ${table};" | tr -cd '0-9')
    if [ -z "$remaining" ]; then
      echo "Could not count ${table} after sanitising; refusing to leave this environment usable."
      exit 1
    fi
    if [ "$remaining" != "0" ]; then
      echo "Sanitisation did not clear the ${table} table; refusing to leave this environment usable."
      exit 1
    fi
  done
  # After the check, never before it: a sanitise that did not happen must
  # not be handed an address or a password to put back.
  restore_addresses
  # The kept addresses are production's; nothing needs them after this.
  rm -f "$kept_addresses"
  restore_maintainer_login
  echo "Sanitised."
}

if may_sync; then
  echo "Replacing this environment's database with a copy of production."
  echo "  target: ${environment_name:-unnamed} (${environment_type:-untyped})"
  echo "  source: ${production_alias}"
  load_from_production
  copy_files_from_production
  sanitise
fi

if has_database; then
  echo "Updating the site."
  drush deploy --yes
else
  echo "No database to update. Installing the site from its committed configuration."
  # A password drush did not generate is one it does not print into the deploy log.
  drush site:install --existing-config --yes --account-pass="$(head -c 32 /dev/urandom | base64)"
  # Without this, the web found no field types after the first install on Lagoon.
  drush cache:rebuild
fi

# The frontend's consumer comes from production's database, where neither
# this environment's callback nor the sign-in settings may be.
echo "Allowing this environment's frontend to sign editors in."
drush druxtjsorg:oauth-client

# The consumer the frontend registers its preview target on. Its secret is
# this environment's DRUXT_NODE_PREVIEW_CLIENT_SECRET, set again on every
# rollout, because a copied database holds a sanitised one.
echo "Letting this environment's frontend register its preview target."
drush druxtjsorg:preview-registrar

keys="$app/drupal/web/sites/default/files/private/oauth"
if [ ! -s "$keys/private.key" ] || [ ! -s "$keys/public.key" ]; then
  echo "Generating the Simple OAuth keys."
  mkdir -p "$keys"
  rm -f "$keys/private.key" "$keys/public.key"
  drush php:eval "\\Drupal::service('simple_oauth.key.generator')->generateKeys('$keys');"
  chmod 600 "$keys/private.key" "$keys/public.key"
fi

drush cache:rebuild

# Record the revision this rollout applied, now that its updates and its
# configuration import have succeeded. The frontend waits for this to match
# the revision it was built from before it builds, so it is written last:
# writing it earlier would tell the frontend the site was ready while the
# steps above were still running, which is the failure it prevents.
#
# `set -e` means an earlier failure never reaches this line, so an
# interrupted rollout leaves the previous revision in place rather than
# claiming this one.
if [ -n "${LAGOON_GIT_SHA:-}" ]; then
  echo "Recording the deployed revision ${LAGOON_GIT_SHA}."
  drush state:set druxt_docs.deployed_revision "$LAGOON_GIT_SHA" --input-format=string --yes
else
  echo "No LAGOON_GIT_SHA in this environment; leaving the deployed revision unset."
fi
