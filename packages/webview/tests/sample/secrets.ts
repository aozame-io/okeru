import { getSecret, setSecret } from '../../src/inPage';
import { write, type Handle } from './file';

/** What came of it, or the name of what went wrong. What is said of it must not have the secret in it. */
async function outcome(task: () => Promise<unknown>): Promise<unknown> {
  try {
    return await task();
  } catch (error) {
    if (!(error instanceof Error)) return error;
    return error.message.includes('秘密') ? error.message : error.name;
  }
}

/** Puts secrets away, or looks for them after the app was opened again (../secrets.ts). */
export async function trySecrets(handle: Handle): Promise<void> {
  const token = (): Promise<unknown> => outcome(async () => (await getSecret('token')) ?? null);
  const done: Record<string, unknown> = { atFirst: await token() };
  if (handle.name === 'secrets-again.txt') {
    await setSecret('token', null);
    done['gone'] = await token();
    // There is none any more, which is no error
    await setSecret('token', null);
  } else {
    done['put'] = await outcome(async () => setSecret('token', '前の秘密'));
    done['replaced'] = await outcome(async () => setSecret('token', '秘密 🔑'));
    done['got'] = await token();
    if (handle.name === 'secrets.txt') {
      const longest = 'a'.repeat(2560);
      await setSecret('長い', longest);
      done['longest'] = (await getSecret('長い')) === longest;
      await setSecret('長い', '');
      done['empty'] = await getSecret('長い');
      await setSecret('長い', null);
      done['tooLong'] = await outcome(async () => setSecret('長い', '秘密'.repeat(500)));
      // Where the system can ask who the person is, nobody is here to answer: it is put away, and not taken out
      const verify = 'try it';
      done['locked'] = await outcome(async () => {
        await setSecret('長い', '秘密', { verify });
        return 'put away';
      });
      await setSecret('長い', null);
      done['tooLongToLock'] = await outcome(async () =>
        setSecret('長い', 'a'.repeat(2049), { verify }),
      );
      done['noName'] = await outcome(async () => setSecret('', '秘密'));
    }
  }
  await write(handle, JSON.stringify({ ...done, next: 'end' }));
}
