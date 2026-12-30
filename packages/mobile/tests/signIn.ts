/** 端末の試験（device.ts）のうち、ブラウザーでのログイン。サービスの代わりは server.ts */
import { expect } from 'bun:test';

import { page, PORT } from './server';

type Hands = {
  adb: string;
  isAndroid: boolean;
  change: (path: string, from: string, to: string) => Promise<void>;
  said: (name: string) => Promise<string>;
  picture: (name: string) => Promise<void>;
  /** 別のアプリの画面が前に出るまで待つ */
  leaves: () => Promise<unknown>;
};

/** アプリを組み立てる前に */
export async function prepare({ adb, isAndroid, change }: Hands): Promise<void> {
  // アプリは、暗号の無い http へは行けない。試験のサーバーとだけ話せるようにする
  if (isAndroid) {
    await change(
      'android/app/src/main/AndroidManifest.xml',
      '<application',
      '<application android:usesCleartextTraffic="true"',
    );
    await Bun.$`${adb} reverse tcp:${PORT} tcp:${PORT}`.quiet();
  } else {
    await change(
      'ios/App/Info.plist',
      '<plist version="1.0"><dict>',
      '<plist version="1.0"><dict><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>',
    );
  }

  if (isAndroid) {
    // Chrome を初めて開いたときの案内が、ログインの画面を隠す
    const flags = 'chrome --disable-fre --no-first-run --no-default-browser-check';
    await Bun.$`${adb} shell ${`echo '${flags}' > /data/local/tmp/chrome-command-line`}`.quiet();
    await Bun.$`${adb} shell am set-debug-app --persistent com.android.chrome`.quiet();
    return;
  }
  // 本物は、ログインしてよいかを先に人に聞く。試験では押せないので、聞かない形にする
  await change(
    'ios/App/PageController.swift',
    'prefersEphemeralWebBrowserSession = false',
    'prefersEphemeralWebBrowserSession = true',
  );
}

export async function trySignIn({ adb, isAndroid, said, picture, leaves }: Hands): Promise<void> {
  page.next = 'signIn';
  await Bun.sleep(3000);
  await picture('sign-in');
  expect(await said('signedIn')).toBe('io.example.okeru-sample://signed-in?code=a%20b');
  if (!isAndroid) return;
  // 途中で閉じても、画面は待ち続けない
  page.next = 'close';
  await leaves();
  await Bun.sleep(3000);
  await picture('close');
  await Bun.$`${adb} shell input keyevent BACK`;
  expect(await said('signedIn')).toBe('undefined');
}
