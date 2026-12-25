<script>
  import { startPwa } from '@okeru/okeru';
  const pwa = startPwa();
  let t = $state('');
</script>

<h1>svelte</h1>
<p id="s">{JSON.stringify($pwa)}</p>
<button
  onclick={async () => {
    t = (await import('./late')).text;
  }}>late</button
><i>{t}</i>
