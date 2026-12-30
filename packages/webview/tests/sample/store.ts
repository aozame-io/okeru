/** What an app does in another way once it came from the Microsoft Store (../store.ts). */
import {
  callHelper,
  hasCommand,
  opensAtLogin,
  setCommand,
  setOpensAtLogin,
} from '../../src/inPage';
import { write, type Handle } from './file';

export async function fromStore(handle: Handle): Promise<void> {
  const visits = Number(localStorage.getItem('visits') ?? '0') + 1;
  localStorage.setItem('visits', String(visits));
  const login = [await opensAtLogin()];
  await setOpensAtLogin(true, { hidden: true });
  login.push(await opensAtLogin());
  await setOpensAtLogin(false);
  login.push(await opensAtLogin());
  let refused = 'nothing';
  try {
    await setCommand(false);
  } catch (error) {
    refused = (error as Error).name;
  }
  await setCommand(true);
  const command = [await hasCommand(), refused];
  const helper = await callHelper('echo', 'yes');
  // Its name is written in another way in the package
  const file = await fetch('./[id]%20%E3%83%A1%E3%83%A2.txt');
  const text = await file.text();
  await write(handle, JSON.stringify({ visits, login, command, helper, text }));
  window.close();
}
