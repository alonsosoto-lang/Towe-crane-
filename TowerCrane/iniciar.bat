@echo off
REM Gemelo digital de la grua torre - doble clic para iniciar
cd /d "%~dp0"
if not exist .venv (
  echo Creando entorno de Python...
  python -m venv .venv
  call .venv\Scripts\activate.bat
  python -m pip install --upgrade pip
  pip install -r requirements.txt
) else (
  call .venv\Scripts\activate.bat
)
python servidor\main.py %*
pause
