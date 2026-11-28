@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo.
echo  ==========================================
echo   NecroCard - replay check (one click)
echo  ==========================================
echo.
echo  [1/3] run the greenhouse stack (no network)...
echo.
call npm run demo -- --stack examples/greenhouse-ward.stack.json
if errorlevel 1 goto fail
echo.
echo  [2/3] find the newest run record...
for /f "delims=" %%i in ('node tools\latest-run.cjs runs') do set "RID=%%i"
if not defined RID goto norecord
echo      runId = %RID%
echo.
echo  [3/3] replay it with the network and the model switched off...
echo.
call npx tsx src/cli.ts replay %RID%
set "CODE=%ERRORLEVEL%"
echo.
echo  ------------------------------------------
echo   replay exit code = %CODE%   (0 = everything matched)
echo  ------------------------------------------
echo.
pause
exit /b 0

:norecord
echo.
echo  No run record found in runs\ - the run step did not save one.
echo  Check that "npm run demo" printed a line starting with "record:".
echo.
pause
exit /b 1

:fail
echo.
echo  The stack run failed - scroll up for the error line.
echo.
pause
exit /b 1
