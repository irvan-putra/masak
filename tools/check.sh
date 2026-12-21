#!/bin/sh
# Every check this repository runs, in one place, so the local command and the CI job cannot
# drift apart. Each step fails the script.
#
#   sh tools/check.sh
#
# The tools come from requirements-dev.txt; CI installs that file first.
set -eu

echo "== ruff (lint)"
ruff check tools tests

echo "== ruff (format)"
ruff format --check tools tests

echo "== pyright"
pyright

echo "== page checks"
python3 tools/page_checks.py

echo "== accessibility (axe in headless Chrome)"
node tools/a11y_check.js

echo "== drawings (the picture is the data)"
node tools/drawing_check.js

echo "== fit (nothing cut off at 411 by 891)"
node tools/fit_check.js

echo "== pytest under coverage"
coverage run --source=tools -m pytest -q
coverage report --show-missing --fail-under=100
