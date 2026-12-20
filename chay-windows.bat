@echo off
rem Mở 3DiS Studio từ thư mục này (Windows). Cần Python: https://www.python.org
cd /d "%~dp0"
start "" http://localhost:8000/index.html
where py >nul 2>nul && (py -m http.server 8000) || (python -m http.server 8000)
