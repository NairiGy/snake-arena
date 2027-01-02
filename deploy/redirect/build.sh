#!/bin/sh
set -eu
cd "$(dirname "$0")"
: "${SNAKE_HOST:?Set the host of the Snake Arena API}"
mkdir -p dist
sed "s/__SNAKE_HOST__/$SNAKE_HOST/g" index.html > dist/index.html
cp startup.js ../../apps/web/public/sample.json dist/
