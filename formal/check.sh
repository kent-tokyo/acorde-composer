#!/usr/bin/env bash
# Model-check the TLA+ specifications.
#
#   TLA2TOOLS_JAR=/path/to/tla2tools.jar formal/check.sh
#
# Needs Java. TLA+ tools 1.7.4, the same as acorde.
set -euo pipefail
cd "$(dirname "$0")"
: "${TLA2TOOLS_JAR:?set TLA2TOOLS_JAR to tla2tools.jar}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# $1 = module, $2 = configuration, $3 = "holds" or "fails"
tlc() {
  local out="$work/$2.log" status=0
  (cd tla && java -cp "$TLA2TOOLS_JAR" tlc2.TLC -metadir "$work/$2" -config "$2.cfg" "$1.tla") >"$out" 2>&1 || status=$?
  if [[ $3 == holds && $status == 0 ]] && grep -q "No error has been found" "$out"; then
    echo "ok: $2 holds ($(grep -o '[0-9]* distinct states found' "$out" | tail -1))"
  elif [[ $3 == fails ]] && grep -q "Invariant .* is violated" "$out"; then
    echo "ok: $2 has the expected counterexample"
  else
    cat "$out"
    echo "FAILED: $2 was expected to be: $3" >&2
    exit 1
  fi
}

tlc SaveState SaveState holds
tlc SaveState SaveStateLosesEdits fails
tlc SaveState SaveStateWrongFile fails
tlc SaveState SaveStateStaleDraft fails
tlc Drafts Drafts holds
tlc Drafts DraftsEvictsAll fails
tlc Drafts DraftsDiscardsLive fails
tlc Replace Replace holds
tlc Replace ReplaceByValue fails
tlc Replace ReplaceKeepsDropped fails
tlc Update Update holds
tlc Update UpdateTakesOver fails
tlc Engine Engine holds
tlc Engine EngineReusesRevisions fails
