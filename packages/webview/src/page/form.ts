/**
 * What a form is sent as. A web view would do that too, but makes one piece of memory of all of it, and of its files. Here the files
 * stay where they are until each piece leaves.
 */
const lines = (text: string): string => text.replaceAll(/\r\n|\r|\n/gu, '\r\n');
/** https://html.spec.whatwg.org/#multipart-form-data */
const quoted = (text: string): string =>
  `"${text.replaceAll('\n', '%0A').replaceAll('\r', '%0D').replaceAll('"', '%22')}"`;

export function blobOf(form: FormData): Blob {
  const boundary = `----okeru${crypto.randomUUID().replaceAll('-', '')}`;
  const parts = [...form].flatMap(([name, value]) => {
    const about = `--${boundary}\r\nContent-Disposition: form-data; name=${quoted(lines(name))}`;
    if (typeof value === 'string') return [`${about}\r\n\r\n${lines(value)}\r\n`];
    const type = value.type === '' ? 'application/octet-stream' : value.type;
    return [
      `${about}; filename=${quoted(value.name)}\r\nContent-Type: ${type}\r\n\r\n`,
      value,
      '\r\n',
    ];
  });
  return new Blob([...parts, `--${boundary}--\r\n`], {
    type: `multipart/form-data; boundary=${boundary}`,
  });
}
