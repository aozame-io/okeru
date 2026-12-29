import { $ } from 'bun';
const { platform } = process;
const file = `${process.cwd()}/said.json`;
await Bun.write(file, '{}');
await $`bun add @okeru/webview@0.1.0`.quiet();
await $`bunx @okeru/webview page --id io.example.probe --app-version 1.0.0 --out app`;
const { programIn } = await import('@okeru/webview').catch(() => ({ programIn: undefined })) as any;
const find = platform === 'darwin' ? await $`find app -path "*MacOS/*" -type f`.text() : platform === 'win32' ? [...new Bun.Glob('app/**/*.exe').scanSync('.')][0] : await $`find app -type f -perm -u+x`.text();
const program = String(find).trim().split('\n')[0]!;
console.log(program);
const run = async (label: string, change?: () => Promise<unknown>) => {
  await Bun.write(file, '{}');
  const app = Bun.spawn([program, file], { stdio: ['ignore', 'inherit', 'inherit'] });
  let said = '';
  let changed = false;
  for (let i = 0; i < 45; i++) {
    await Bun.sleep(1000);
    said = await Bun.file(file).text();
    if (said.includes('"first"') && !changed) {
      changed = true;
      if (platform === 'darwin') console.log((await $`pmset -g assertions`.nothrow().text()).split('\n').filter((l) => /probe|WebKit|Display/i.test(l)).join('\n'));
      if (platform === 'win32') console.log(await $`powercfg /requests`.nothrow().text());
      await change?.();
    }
    if (said.includes('"last"')) break;
  }
  console.log(`== ${label}\n${said}`);
  app.kill();
  await app.exited;
};
const ps = (s: string) => $`powershell -NoProfile -Command ${s}`.nothrow();
if (platform === 'win32') {
  const key = 'HKCU:\\Software\\Microsoft\\Accessibility';
  const tell = `Add-Type -Namespace W -Name B -MemberDefinition '[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r);'; $r=[IntPtr]::Zero; `;
  await run('plain, then dark', () => ps(`${tell} Set-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize AppsUseLightTheme 0; [W.B]::SendMessageTimeout([IntPtr]0xffff,0x1A,[IntPtr]::Zero,'ImmersiveColorSet',2,2000,[ref]$r)`));
  await run('text 150 while open', () => ps(`${tell} New-Item -Force '${key}' | Out-Null; New-ItemProperty -Force '${key}' TextScaleFactor -PropertyType DWord -Value 150 | Out-Null; [W.B]::SendMessageTimeout([IntPtr]0xffff,0x1A,[IntPtr]::Zero,'WindowMetrics',2,2000,[ref]$r)`));
  await run('text 150 from the start');
} else if (platform === 'darwin') {
  await run('plain, then dark', () => $`osascript -e 'tell application "System Events" to tell appearance preferences to set dark mode to true'`.nothrow());
  await $`defaults read com.apple.universalaccess`.nothrow();
  await $`defaults write com.apple.universalaccess FontSizeCategory -dict global XXL`.nothrow();
  await run('FontSizeCategory');
} else await run('linux');
