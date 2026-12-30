/** ビルドの設定に足す。絵を読む WebAssembly（src/picture/decoders.ts）を縮めて、dist に置く。そのままだと合わせて 4 MB ある */
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

const compressed = promisify(brotliCompress);

export const pictureDecoders: Bun.BunPlugin = {
  name: 'picture-decoders',
  setup(build) {
    build.onLoad({ filter: /\.wasm$/u }, async ({ path }) => {
      const bytes = await Bun.file(path).bytes();
      const params = { [constants.BROTLI_PARAM_LGWIN]: constants.BROTLI_MAX_WINDOW_BITS };
      return { contents: await compressed(bytes, { params }), loader: 'file' };
    });
  },
};
