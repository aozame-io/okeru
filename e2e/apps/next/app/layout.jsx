export const metadata = { manifest: '/manifest.webmanifest' };
export default function L({ children }) {
  return (
    <html>
      <body>{children}</body>
    </html>
  );
}
