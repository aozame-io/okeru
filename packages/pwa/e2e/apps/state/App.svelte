<script lang="ts">
  import { createTask } from '@okeru/pwa';

  import { lengthOf } from './rust';

  let word = $state('a');
  const task = createTask((signal, text: string) => lengthOf(text, { signal }));
  $effect(() => {
    task.run(word);
    return task.stop;
  });
</script>

<input bind:value={word} aria-label="svelte" />
<p class="task">{$task.isRunning ? '…' : ($task.error?.message ?? $task.value)}</p>
