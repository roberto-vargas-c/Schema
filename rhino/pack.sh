#!/usr/bin/env bash
# Builds the plug-in for Rhino 8 and Rhino 9 and packs each as a .yak file (Rhino's package format) in rhino/dist.
# A .yak is installed by dragging it onto a Rhino window, or published to Rhino's package manager with `yak push`.
# The same files are copied to public/downloads, which is where Schema's profile page offers them from: run this and
# commit them whenever the plug-in changes (and raise <Version> in SchemaRhino.csproj and RHINO_PLUGIN_VERSION in
# src/lib/rhinoPlugin.ts together; tests/rhino.test.ts checks they agree).
# Needs the .NET SDK 8 or newer. Usage: rhino/pack.sh
set -euo pipefail
cd "$(dirname "$0")"

version=$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' SchemaRhino/SchemaRhino.csproj)
rm -rf dist && mkdir -p dist

pack() { # pack <rhino major> <frameworks…>
  local major=$1; shift
  dotnet build SchemaRhino/SchemaRhino.csproj -c Release -p:RhinoMajor="$major" --nologo -v quiet
  local stage="build/yak/rh$major"
  rm -rf "$stage" && mkdir -p "$stage"
  for framework in "$@"; do
    mkdir -p "$stage/$framework"
    cp "build/bin/rh$major/SchemaRhino/Release/$framework/SchemaRhino.rhp" "$stage/$framework/"
  done
  cat > "$stage/manifest.yml" <<MANIFEST
---
name: schematrace
version: $version
authors:
- Schema
description: >
  Send models, views and materials from Rhino to your Schema boards, render viewports with AI,
  and keep the board open beside the model.
url: https://schematrace.app
keywords:
- schema
- whiteboard
- render
- materials
MANIFEST
  local out="$PWD/dist/schematrace-$version-rh${major}_0-any.yak"
  (cd "$stage" && python3 -c "
import sys, zipfile, pathlib
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    for p in sorted(pathlib.Path('.').rglob('*')):
        if p.is_file(): z.write(p, p.as_posix())
" "$out")
  echo "packed $out"
}

pack 8 net7.0 net48
pack 9 net8.0 net48

rm -f ../public/downloads/schematrace-*.yak
cp dist/*.yak ../public/downloads/
echo "copied to public/downloads"
