import { renewPush, startPush, startPwa } from '@okeru/pwa';
startPwa();
const said = document.querySelector('#said')!;
document.querySelector('#on')!.addEventListener('click', async () => {
  said.textContent = await startPush().catch((error) => String(error));
});
said.textContent = `at first ${await renewPush()}`;
