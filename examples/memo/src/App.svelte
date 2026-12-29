<script lang="ts">
  import { startPwa } from '@okeru/pwa';

  import { load, save } from './notes';

  // startPwa() が返すものは Svelte のストアの形なので、$ を付けるだけで使える
  const pwa = startPwa();

  let notes = $state(load());
  let text = $state('');
  $effect(() => save(notes));

  function add(event: SubmitEvent): void {
    event.preventDefault();
    if (text.trim() === '') return;
    notes.unshift({ id: crypto.randomUUID(), text: text.trim(), at: Date.now() });
    text = '';
  }
  const remove = (id: string): void => {
    notes = notes.filter((note) => note.id !== id);
  };
</script>

<header>
  <h1>メモ</h1>
  {#if !$pwa.online}<span class="offline">オフライン（書いても大丈夫）</span>{/if}
</header>

<!-- 書いている途中で画面が変わらないように、更新は押してもらってから -->
{#if $pwa.ready}
  <p class="news">
    新しいバージョンがあるよ。
    <button onclick={pwa.update}>更新する</button>
  </p>
{/if}

<main>
  <form onsubmit={add}>
    <textarea bind:value={text} rows="3" aria-label="新しいメモ" placeholder="書いてみてね"
    ></textarea>
    <button class="main">残す</button>
  </form>
  <ul>
    {#each notes as note (note.id)}
      <li>
        <p>{note.text}</p>
        <small>{new Date(note.at).toLocaleString('ja-JP')}</small>
        <button onclick={() => remove(note.id)}>消す</button>
      </li>
    {:else}
      <li>まだ何も無いよ。</li>
    {/each}
  </ul>
</main>
