#!/usr/bin/env bash
# CI bootstrap; not run on a shop owner's phone.
set -euo pipefail
SDK_ROOT="${ANDROID_HOME:-${RUNNER_TEMP:-/tmp}/kotalabs-android-sdk}"
export ANDROID_HOME="$SDK_ROOT" ANDROID_SDK_ROOT="$SDK_ROOT"
SDK_MANAGER=""
if command -v sdkmanager >/dev/null 2>&1; then
  SDK_MANAGER="$(command -v sdkmanager)"
else
  for candidate in "$SDK_ROOT/cmdline-tools/latest/bin/sdkmanager" /usr/local/lib/android/sdk/cmdline-tools/latest/bin/sdkmanager; do
    if [ -x "$candidate" ]; then SDK_MANAGER="$candidate"; break; fi
  done
fi
if [ -z "$SDK_MANAGER" ]; then
  mkdir -p "$SDK_ROOT/cmdline-tools"
  ARCHIVE="$(mktemp --suffix=.zip)"
  TOOLS="$(mktemp -d)"
  trap 'rm -f "$ARCHIVE"; rm -rf "$TOOLS"' EXIT
  curl --fail --location --retry 2 --connect-timeout 20 --max-time 180 https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip -o "$ARCHIVE"
  unzip -q "$ARCHIVE" -d "$TOOLS"
  mv "$TOOLS/cmdline-tools" "$SDK_ROOT/cmdline-tools/latest"
  SDK_MANAGER="$SDK_ROOT/cmdline-tools/latest/bin/sdkmanager"
fi
"$SDK_MANAGER" --sdk_root="$SDK_ROOT" --licenses < <(yes)
"$SDK_MANAGER" --sdk_root="$SDK_ROOT" 'platforms;android-36' 'build-tools;36.0.0' 'platform-tools'
if [ -n "${GITHUB_ENV:-}" ]; then
  echo "ANDROID_HOME=$SDK_ROOT" >> "$GITHUB_ENV"
  echo "ANDROID_SDK_ROOT=$SDK_ROOT" >> "$GITHUB_ENV"
fi
