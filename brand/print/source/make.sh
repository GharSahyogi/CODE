#!/bin/sh
# Makes every print file again. Change names in details.json first, then run: sh brand/print/source/make.sh
# An ID card photo goes in this folder, with its file name in "photo". Remove "example" for a card that will be printed.
set -e
cd "$(dirname "$0")"
# Real names and numbers are never committed, so a new copy of the project starts from the example.
[ -f details.json ] || cp details.example.json details.json
work=$(mktemp -d)
node shapes.mjs "$work"
xcrun swift make.swift "$work" ..
rm -r "$work"
