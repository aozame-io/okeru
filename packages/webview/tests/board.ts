/** The clipboard, as another app has it. */
const board = {
  darwin: { read: ['pbpaste'], write: ['pbcopy'] },
  win32: {
    read: [
      'powershell',
      '-NoProfile',
      '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw',
    ],
    write: [
      'powershell',
      '-NoProfile',
      '-Command',
      '[Console]::InputEncoding=[Text.Encoding]::UTF8; Set-Clipboard ([Console]::In.ReadToEnd())',
    ],
  },
}[process.platform as string] ?? {
  read: ['xclip', '-selection', 'clipboard', '-o'],
  write: ['xclip', '-selection', 'clipboard'],
};
const env = { ...process.env, LC_ALL: 'en_US.UTF-8' };
export async function put(text: string): Promise<void> {
  // What is written has to be let go of: xclip stays for as long as it is asked for it
  await Bun.spawn(board.write, { env, stdio: [new Blob([text]), 'ignore', 'ignore'] }).exited;
}
export const copied = async (): Promise<string> => {
  const said = await Bun.$`${board.read}`.env(env).text();
  return said.trim();
};
