const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log('========================================================');
console.log('   SmartPOS Enterprise - Windows Desktop Builder        ');
console.log('   Target Online URL: https://smartpos.brositpos.com   ');
console.log('========================================================\n');

const projectRoot = path.resolve(__dirname, '..');
const stageDir = path.join(projectRoot, 'electron-build-stage');
const outDir = path.join(projectRoot, 'release-builds');
const desktopDir = 'C:\\Users\\admin\\Desktop';

// 1. Prepare Staging Folder
console.log('>>> [1/4] Preparing Clean Electron Staging Directory...');
if (fs.existsSync(stageDir)) {
  fs.rmSync(stageDir, { recursive: true, force: true });
}
fs.mkdirSync(stageDir, { recursive: true });
fs.mkdirSync(path.join(stageDir, 'bin'), { recursive: true });

// Copy essential electron runtime files
fs.copyFileSync(path.join(projectRoot, 'electron', 'main.js'), path.join(stageDir, 'main.js'));
fs.copyFileSync(path.join(projectRoot, 'electron', 'preload.js'), path.join(stageDir, 'preload.js'));
fs.copyFileSync(path.join(projectRoot, 'electron', 'win-spooler.js'), path.join(stageDir, 'win-spooler.js'));
fs.copyFileSync(path.join(projectRoot, 'electron', 'offscreen-rasterizer.js'), path.join(stageDir, 'offscreen-rasterizer.js'));

// Copy native spooler executable
const rawPrintExe = path.join(projectRoot, 'electron', 'bin', 'SmartPOSRawPrint.exe');
if (fs.existsSync(rawPrintExe)) {
  fs.copyFileSync(rawPrintExe, path.join(stageDir, 'bin', 'SmartPOSRawPrint.exe'));
}

// Copy icon
const iconSrc = path.join(projectRoot, 'src', 'assets', 'favicon.ico');
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.join(stageDir, 'icon.ico'));
}

// Staging package.json
const stagePkg = {
  name: 'smartpos-desktop',
  productName: 'SmartPOS Enterprise',
  version: '1.0.0',
  description: 'SmartPOS Cloud POS Desktop Application',
  main: 'main.js',
  author: 'SmartPOS'
};
fs.writeFileSync(path.join(stageDir, 'package.json'), JSON.stringify(stagePkg, null, 2), 'utf8');

// Default config.json pointing to live online domain
const defaultConfig = {
  url: 'https://smartpos.brositpos.com',
  name: 'SmartPOS Enterprise Live Cloud'
};
fs.writeFileSync(path.join(stageDir, 'config.json'), JSON.stringify(defaultConfig, null, 2), 'utf8');

// 2. Package App
console.log('>>> [2/4] Packaging Windows Desktop Executable...');
execSync(`npx --yes electron-packager "${stageDir}" "SmartPOS" --platform=win32 --arch=x64 --out="${outDir}" --overwrite --icon="${path.join(stageDir, 'icon.ico')}"`, {
  stdio: 'inherit',
  cwd: projectRoot
});

// 3. Deploy to Desktop
console.log('>>> [3/4] Deploying to Desktop...');
const packDir = path.join(outDir, 'SmartPOS-win32-x64');
const desktopFolder = path.join(desktopDir, 'SmartPOS-Desktop-App');
if (fs.existsSync(packDir)) {
  if (fs.existsSync(desktopFolder)) {
    fs.rmSync(desktopFolder, { recursive: true, force: true });
  }
  fs.cpSync(packDir, desktopFolder, { recursive: true });
  console.log(`>>> SUCCESS: Application folder deployed to: ${desktopFolder}`);

  // Create shortcut on desktop
  const psScriptPath = path.join(__dirname, 'create-desktop-shortcut.ps1');
  if (fs.existsSync(psScriptPath)) {
    execSync(`powershell -ExecutionPolicy Bypass -File "${psScriptPath}"`, { stdio: 'inherit' });
  }
}

// 4. Update Desktop ZIP for easy distribution
console.log('>>> [4/4] Creating SmartPOS-Windows-App.zip for sharing to any system...');
const zipTarget = path.join(desktopDir, 'SmartPOS-Windows-App.zip');
execSync(`powershell -NoProfile -Command "Compress-Archive -Path '${desktopFolder}\\*' -DestinationPath '${zipTarget}' -Force"`, {
  stdio: 'inherit'
});
console.log(`>>> SUCCESS: Distribution zip created: ${zipTarget}`);

console.log('\n========================================================');
console.log('>>> BUILD COMPLETE & READY TO USE!');
console.log('    1. Open from Desktop: Double-click "SmartPOS.lnk"');
console.log('    2. Application Folder: C:\\Users\\admin\\Desktop\\SmartPOS-Desktop-App');
console.log('    3. Share to Any System: C:\\Users\\admin\\Desktop\\SmartPOS-Windows-App.zip');
console.log('========================================================\n');
