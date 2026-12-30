/** `okeru-webview signing` on a Mac: what is there, and what is the next thing to do. */
import { ran } from '../../../core/src/ran';
import { endOf, giveToGitHub, REQUEST, request, take } from './appleFiles';
import { identities } from './keychain';
import { PROFILE } from './mac';
import type { Step, Told } from './prepare';

const MAKE = 'https://developer.apple.com/account/resources/certificates/add';
const NOTARY_KEYS = 'https://appstoreconnect.apple.com/access/integrations/api';
/** Apple's certificates for it last a year. */
const SOON = 30 * 24 * 60 * 60 * 1000;

export async function prepareMac(files: readonly string[], told: Told): Promise<Step[]> {
  await files.reduce(async (before, path) => {
    await before;
    await take(path, told);
  }, Promise.resolve());
  const given = told.github === undefined ? [] : await giveToGitHub(told.github);

  const [found, profile, ends] = await Promise.all([
    identities(),
    ran('xcrun', ['notarytool', 'history', '--keychain-profile', PROFILE]),
    endOf('Developer ID Application'),
  ]);
  const app = found.find(({ kind }) => kind === 'Developer ID Application');
  const pkg = found.find(({ kind }) => kind === 'Developer ID Installer');
  const isSoon = ends !== undefined && ends.getTime() - Date.now() < SOON;
  const isTaken = ends !== undefined && ends.getTime() > Date.now();
  const hasCertificate = app !== undefined && !isSoon;
  if (!hasCertificate) await request();
  const isUnknown = app === undefined && isTaken;
  if (!hasCertificate && !isUnknown) await show(MAKE, '-R', REQUEST);
  else if (hasCertificate && profile.code !== 0) await show(NOTARY_KEYS);
  const untrusted = [
    'The certificate is here, but this Mac does not know who gave it out. Open "Developer ID - G2" from this page once:',
    'https://www.apple.com/certificateauthority/',
  ];
  const make = [
    ...(isSoon
      ? [`The one here ends on ${ends.toISOString().slice(0, 10)}. Make the next one:`]
      : []),
    'It takes a membership of the Apple Developer Program (paid, by the year), and its Account Holder.',
    `1. Open ${MAKE}`,
    '2. Choose "Developer ID Application", and "G2 Sub-CA" where it asks',
    `3. Give it this file: ${REQUEST}`,
    '4. Download the certificate, and run: okeru-webview signing ~/Downloads/developerID_application.cer',
  ];
  return [
    {
      done: hasCertificate,
      what: 'a certificate "Developer ID Application"',
      how: hasCertificate
        ? [`${app.name}${ends === undefined ? '' : `, until ${ends.toISOString().slice(0, 10)}`}`]
        : isUnknown
          ? untrusted
          : make,
    },
    {
      done: profile.code === 0,
      what: 'a key for notarizing',
      how:
        profile.code === 0
          ? []
          : [
              `1. Open ${NOTARY_KEYS}, and stay at "Team Keys". Others cannot notarize`,
              '2. Make a key with the access "Developer", and download it. Apple gives it only once',
              '3. Run: okeru-webview signing ~/Downloads/AuthKey_….p8 --issuer <the Issuer ID above the keys>',
              ...(/HTTP status code|agreement/iu.test(profile.error)
                ? [`Apple said: ${profile.error}`]
                : []),
            ],
    },
    { done: hasCertificate && profile.code === 0, what: 'okeru-webview installer --sign' },
    ...(pkg === undefined && hasCertificate
      ? [
          {
            done: true,
            what: 'only for --choices, which makes a .pkg: a certificate "Developer ID Installer" is missing',
            how: [`Make it in the same way, with the same file: ${await requested()}`],
          },
        ]
      : []),
    ...(given.length > 0
      ? [{ done: true, what: `the secrets of ${told.github ?? ''}: ${given.join(', ')}` }]
      : []),
  ];
}

/** The page of Apple, and the file for it in Finder, where it can be dragged from. Only for a person: a script gets the words. */
async function show(page: string, ...file: readonly string[]): Promise<void> {
  if (!process.stdout.isTTY) return;
  await ran('open', [page]);
  if (file.length > 0) await ran('open', file);
}

const requested = async (): Promise<string> => {
  await request();
  return REQUEST;
};
