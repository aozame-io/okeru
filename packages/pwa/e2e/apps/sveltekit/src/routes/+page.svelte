<script>
  import { startPwa } from '@okeru/pwa';
  const pwa = startPwa();
  let t = $state('');
</script>

<h1>kit</h1>
<p id="s">{JSON.stringify($pwa)}</p>
<button
  onclick={async () => {
    t = (await import('../late.js')).text;
  }}
>
  late
</button><i>{t}</i><a href="/about">about</a>
