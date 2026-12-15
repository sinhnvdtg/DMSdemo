@echo off
rem Chay He thong DMS tren may nay: nhap dup file nay.
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
cd /d "%~dp0"
title He thong DMS

set PY=
where python >nul 2>nul && set PY=python
if not defined PY where py >nul 2>nul && set PY=py
if not defined PY (
  echo Khong tim thay Python. Cai Python 3 tai https://www.python.org/downloads/
  echo Khi cai, nho tick "Add python.exe to PATH". Cai xong chay lai file nay.
  pause
  exit /b 1
)

if not exist "data\customers.js" (
  echo Chua co du lieu khach hang, dang tao tu DM_KH.XLSX ...
  %PY% tools\import_dm_kh.py || (pause & exit /b 1)
)

%PY% tools\serve.py %*
if errorlevel 1 pause
