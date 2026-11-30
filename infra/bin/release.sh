# The release number's rules at the deploy (Story 33.1, infra/PUBLISHING.md "The version"):
# functions over a git checkout, with git and sed as the only outside commands (no Node, no jq
# on the host) and bash 3.2. Sourced by infra/bin/deploy and scripts/deploy.test.ts, never run.
# shellcheck shell=bash

RELEASE_VERSION_REGEX='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'

# Three numbers as SemVer 2.0.0 writes them: no v, no leading zero, no pre-release, no build metadata.
release_is_version() { [[ "$1" =~ $RELEASE_VERSION_REGEX ]]; }

# release_next patch|minor|major <version>: that version one step up.
release_next() {
  local major minor patch
  IFS=. read -r major minor patch <<<"$2"
  case "$1" in
    patch) echo "$major.$minor.$((patch + 1))" ;;
    minor) echo "$major.$((minor + 1)).0" ;;
    major) echo "$((major + 1)).0.0" ;;
  esac
}

# release_higher <a> <b>: whether version a is above version b.
release_higher() {
  local a1 a2 a3 b1 b2 b3
  IFS=. read -r a1 a2 a3 <<<"$1"
  IFS=. read -r b1 b2 b3 <<<"$2"
  [ "$a1" -ne "$b1" ] && { [ "$a1" -gt "$b1" ]; return; }
  [ "$a2" -ne "$b2" ] && { [ "$a2" -gt "$b2" ]; return; }
  [ "$a3" -gt "$b3" ]
}

# release_commit <root> <ref>: the full commit a ref or a (possibly short) sha names; fails when the clone lacks it.
release_commit() { git -C "$1" rev-parse --verify --quiet "$2^{commit}" 2>/dev/null; }

# release_version_at <root> <commit>: the top-level `version` of the root package.json of a commit, empty without one.
release_version_at() {
  local text
  text="$(git -C "$1" show "$2:package.json" 2>/dev/null)" || return 1
  sed -n 's/^  "version": *"\([^"]*\)".*/\1/p' <<<"$text"
}

# release_contract_at <root> <commit> CONTRACT_VERSION|MIN_CONTRACT_VERSION: the number a commit carries; fails when unreadable.
release_contract_at() {
  local text value
  text="$(git -C "$1" show "$2:packages/domain/src/contract/version.ts" 2>/dev/null)" || return 1
  value="$(sed -n "s/^export const $3 = \([0-9][0-9]*\);.*/\1/p" <<<"$text")"
  [[ "$value" =~ ^[0-9]+$ ]] || return 1
  echo "$value"
}

# release_highest_tag <root> <commit>: the highest vX.Y.Z tag reachable from the commit, without its v; empty when none.
release_highest_tag() {
  local tag highest=""
  while read -r tag; do
    release_is_version "${tag#v}" || continue
    if [ -z "$highest" ] || release_higher "${tag#v}" "$highest"; then highest="${tag#v}"; fi
  done <<<"$(git -C "$1" tag --merged "$2" --list 'v[0-9]*' 2>/dev/null)"
  echo "$highest"
}

# release_check <root> <commit> <recorded>: whether the commit may be built and deployed. <recorded>
# is the commit production recorded (`none` when nothing was recorded, empty when it could not be
# read). Prints what it accepted, or why it refuses (both versions, and the step expected) and
# returns 1.
release_check() {
  local root="$1" commit="$2" recorded="$3"
  local version shown tagged recorded_commit="" recorded_version="" last last_commit options step
  version="$(release_version_at "$root" "$commit")" || version=""
  shown="${version:-no version}"
  shown="${shown//$'\n'/ and }"

  if [ -z "$recorded" ]; then
    echo "package.json has $shown, and the commit recorded in production could not be read, so the last release and the next version are unknown; check the AWS login and run it again"
    return 1
  fi
  if [ "$recorded" = "$commit" ]; then
    echo "version $shown: this commit is the one recorded in production, deployed again"
    return 0
  fi
  tagged=""
  if release_is_version "$version"; then
    tagged="$(release_commit "$root" "refs/tags/v$version")" || tagged=""
    if [ "$tagged" = "$commit" ]; then
      echo "version $version: the tag v$version is on this commit, so the step and the contract are not checked"
      return 0
    fi
  fi

  if [ "$recorded" != none ]; then
    recorded_commit="$(release_commit "$root" "$recorded")" || {
      echo "package.json has $shown, and the commit recorded in production ($recorded) is not in this clone, so the last release and the next version are unknown; run git fetch"
      return 1
    }
    recorded_version="$(release_version_at "$root" "$recorded_commit")" || recorded_version=""
    # A commit older than the first version in package.json has none: the tags alone say the last release.
    release_is_version "$recorded_version" || recorded_version=""
  fi
  last="$(release_highest_tag "$root" "$commit")"
  if [ -z "$last" ]; then
    echo "package.json has $shown, and no v* release tag is reachable from this commit, so the last release and the next version are unknown; run git fetch --tags"
    return 1
  fi
  last_commit="$(release_commit "$root" "refs/tags/v$last")"
  if [ -n "$recorded_version" ] && release_higher "$recorded_version" "$last"; then
    last="$recorded_version"
    last_commit="$recorded_commit"
  fi
  options="the next version is $(release_next patch "$last") (PATCH), $(release_next minor "$last") (MINOR) or $(release_next major "$last") (MAJOR)"

  if ! release_is_version "$version"; then
    echo "package.json has $shown, which is not three SemVer numbers such as 1.2.3; the last release is $last and $options"
    return 1
  fi
  if [ "$recorded_version" = "$version" ]; then
    echo "package.json has $version, but production recorded another commit ($recorded_commit) with the same version; the last release is $last and $options"
    return 1
  fi
  if [ -n "$tagged" ]; then
    echo "package.json has $version, but the tag v$version is on another commit ($tagged); the last release is $last and $options"
    return 1
  fi
  step=""
  local name
  for name in patch minor major; do
    [ "$version" = "$(release_next "$name" "$last")" ] && step="$name"
  done
  if [ -z "$step" ]; then
    echo "package.json has $version, which is not one step above the last release $last; $options"
    return 1
  fi

  local contract minimum last_contract last_minimum
  if ! { contract="$(release_contract_at "$root" "$commit" CONTRACT_VERSION)" \
    && minimum="$(release_contract_at "$root" "$commit" MIN_CONTRACT_VERSION)" \
    && last_contract="$(release_contract_at "$root" "$last_commit" CONTRACT_VERSION)" \
    && last_minimum="$(release_contract_at "$root" "$last_commit" MIN_CONTRACT_VERSION)"; }; then
    echo "package.json has $version and the last release is $last, but CONTRACT_VERSION and MIN_CONTRACT_VERSION could not be read from both commits (packages/domain/src/contract/version.ts), so the step is not known to be right; $options"
    return 1
  fi
  local change="CONTRACT_VERSION went from $last_contract to $contract and MIN_CONTRACT_VERSION from $last_minimum to $minimum since the last release $last"
  if [ "${last%%.*}" -ge 1 ] && [ "$minimum" -gt "$last_minimum" ] && [ "$step" != major ]; then
    echo "package.json has $version, but $change; from 1.0.0 on that is a MAJOR step: $(release_next major "$last")"
    return 1
  fi
  if [ "$step" = patch ] && { [ "$contract" != "$last_contract" ] || [ "$minimum" != "$last_minimum" ]; }; then
    echo "package.json has $version, a PATCH step, but $change; that is a MINOR step: $(release_next minor "$last")"
    return 1
  fi
  # No `case` inside $( ): bash 3.2 (the operator's Mac) cannot parse it there.
  case "$step" in
    patch) name=PATCH ;;
    minor) name=MINOR ;;
    major) name=MAJOR ;;
  esac
  echo "version $version: one $name step above the last release $last"
}

# release_tag_commands <root> <commit>: the two commands that tag a deployed commit; nothing when it
# has no version or the tag already exists.
release_tag_commands() {
  local version
  version="$(release_version_at "$1" "$2")" || return 0
  release_is_version "$version" || return 0
  if release_commit "$1" "refs/tags/v$version" >/dev/null; then return 0; fi
  printf 'git tag -a v%s -m "v%s" %s\ngit push origin v%s\n' "$version" "$version" "$2" "$version"
}
