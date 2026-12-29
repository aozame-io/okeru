import { afterAll, beforeAll, expect, test } from 'bun:test';

import { asks, beginAsking, endAsking, wanted } from './asking';

beforeAll(beginAsking);
afterAll(endAsking);

test('the page asks for programs as it is written', async () => {
  const { okeru } = await import('../src/page/system');
  const folder = Object.assign(Object.create(null), { number: 1 }) as FileSystemHandle;
  const questions = await asks(async () => {
    const command = await okeru.startCommand('git', ['log', folder], {
      cwd: '/tmp',
      env: { LANG: 'C' },
    });
    const writer = command.input.getWriter();
    await writer.write('any bytes');
    await writer.close();
    await Promise.all([command.output, command.errors].map((one) => new Response(one).text()));
    expect(await command.ended).toEqual({ code: 0 });
    await command.stop();
    const terminal = await okeru.openTerminal({ cwd: folder });
    await terminal.resize(100, 30);
    expect(await okeru.runInShell('ls')).toEqual({ code: 0, output: '', errors: '' });
  });
  wanted('run', 'output', 'errors', 'end', 'type', 'finish', 'terminal', 'stop').forEach(
    (question) => {
      expect(questions).toContainEqual(question);
    },
  );
});
