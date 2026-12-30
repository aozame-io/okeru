import { createTask } from '@okeru/pwa';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { StrictMode, useEffect, useState, useSyncExternalStore } from 'react';
import useSWR from 'swr';

import { lengthOf, letters } from './rust';

function Query({ word }: { word: string }) {
  const { data, error } = useQuery({
    queryKey: ['length', word],
    queryFn: ({ signal }) => lengthOf(word, { signal }),
    retry: false,
  });
  return <p className="query">{error?.message ?? data}</p>;
}
function Swr({ word }: { word: string }) {
  const { data, error } = useSWR<number, Error>(['length', word], () => lengthOf(word));
  return <p className="swr">{error?.message ?? data}</p>;
}
function Task({ word }: { word: string }) {
  const [task] = useState(() => createTask((signal, text: string) => lengthOf(text, { signal })));
  const { value, error, isRunning } = useSyncExternalStore(task.subscribe, task.get);
  useEffect(() => {
    task.run(word);
    return task.stop;
  }, [task, word]);
  return <p className="task">{isRunning ? '…' : (error?.message ?? value)}</p>;
}
function Stream({ word }: { word: string }) {
  const [task] = useState(() => createTask((signal, text: string) => letters(text, { signal })));
  const { value = '' } = useSyncExternalStore(task.subscribe, task.get);
  useEffect(() => {
    task.run(word);
    return task.stop;
  }, [task, word]);
  return <p className="stream">{value.toUpperCase()}</p>;
}
const client = new QueryClient();
export function App() {
  const [word, setWord] = useState('a');
  return (
    <StrictMode>
      <QueryClientProvider client={client}>
        <input aria-label="react" onChange={({ target }) => setWord(target.value)} value={word} />
        {word === '' ? null : (
          <>
            <Query word={word} />
            <Swr word={word} />
            <Task word={word} />
            <Stream word={word} />
          </>
        )}
      </QueryClientProvider>
    </StrictMode>
  );
}
