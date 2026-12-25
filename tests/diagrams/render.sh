#!/bin/sh
# Convert /tmp/dg/*.svg to PNG and build contact sheets in /tmp/dg/sheets.
set -e
cd /tmp/dg
mkdir -p png sheets
for f in *.svg; do rsvg-convert -z 1.4 -o "png/${f%.svg}.png" "$f"; done
