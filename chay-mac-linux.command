#!/bin/sh
# Mở 3DiS Studio từ thư mục này (macOS / Linux).
cd "$(dirname "$0")"
( sleep 1; (open http://localhost:8000/index.html || xdg-open http://localhost:8000/index.html) >/dev/null 2>&1 ) &
python3 -m http.server 8000
