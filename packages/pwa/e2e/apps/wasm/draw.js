// 図を描くエディターのように、画面とは別のスレッドで、本物の大きい wasm（Skia、7 MB ほど）を使う
import start from 'canvaskit-wasm';
import wasm from 'canvaskit-wasm/bin/canvaskit.wasm?url';

const kit = await start({ locateFile: () => wasm });
const surface = kit.MakeSurface(8, 8);
const canvas = surface.getCanvas();
canvas.clear(kit.Color(255, 0, 0));
const pixel = canvas.readPixels(0, 0, {
  width: 1,
  height: 1,
  colorType: kit.ColorType.RGBA_8888,
  alphaType: kit.AlphaType.Unpremul,
  colorSpace: kit.ColorSpace.SRGB,
});
postMessage(`skia ${pixel.join(' ')}`);
