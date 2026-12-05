@echo off
REM Prompt Lab - PC shutdown helper (v3, secure). This bat does NOT start ComfyUI.
REM Put this bat and shutdown_server.py together in their own folder (e.g. Documents\pc-shutdown), not in the ComfyUI folder.
REM   pc_shutdown_helper.bat                 start silently (no window) - put a shortcut to this in shell:startup
REM   pc_shutdown_helper.bat --pair          show a 6-digit pairing code (10 min, single use) for your phone
REM   pc_shutdown_helper.bat --reset-token   new token (old phones stop working) + pairing code
REM The helper listens on 127.0.0.1 only and registers ONLY this Tailscale path at start:
REM   tailscale serve --bg --set-path /shutdown http://localhost:8189
REM NEVER use tailscale funnel or router port forwarding. Log: helper.log next to this file.
REM Optional: full path of a python.exe if py/python are not installed (e.g. the ComfyUI python_embeded one).
set "PY="
set "PYW="
cd /d "%~dp0"
if not exist "%~dp0shutdown_server.py" (echo [X] shutdown_server.py not found next to this bat & exit /b 1)
if defined PY if not defined PYW set "PYW=%PY:python.exe=pythonw.exe%"
set "MODE=bg"
for %%A in (%*) do (
  if /i "%%~A"=="--pair" set "MODE=fg"
  if /i "%%~A"=="--reset-token" set "MODE=fg"
)
if "%MODE%"=="fg" goto fg
REM --- silent start (no console window) ---
if defined PYW if exist "%PYW%" (start "" "%PYW%" "%~dp0shutdown_server.py" %* & exit /b 0)
where pyw >nul 2>nul && (start "" pyw -3 "%~dp0shutdown_server.py" %* & exit /b 0)
where pythonw >nul 2>nul && (start "" pythonw "%~dp0shutdown_server.py" %* & exit /b 0)
echo [X] pythonw not found - install Python 3 from python.org or set PY= at the top of this file>> "%~dp0helper.log"
exit /b 1
:fg
REM --- foreground (shows the pairing code) ---
if defined PY if exist "%PY%" ("%PY%" "%~dp0shutdown_server.py" %* & exit /b)
where py >nul 2>nul && (py -3 "%~dp0shutdown_server.py" %* & exit /b)
where python >nul 2>nul && (python "%~dp0shutdown_server.py" %* & exit /b)
echo [X] Python not found - install Python 3 from python.org or set PY= at the top of this file
exit /b 1
