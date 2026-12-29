import Pwa from './pwa';

export default function Layout({ children }) {
  return (
    <html>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body>
        <Pwa />
        {children}
      </body>
    </html>
  );
}
