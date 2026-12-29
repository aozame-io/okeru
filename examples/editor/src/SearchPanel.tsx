import { Button, Choice, Highlight, SearchField } from '@najimu/ui/react';
import { useEffect, useState, useSyncExternalStore } from 'react';

import * as desk from './desk';
import type { Hit } from './search/search';

/** 一度に見せる数 */
const SHOWN = 300;

export function SearchPanel() {
  const { read, unsaved } = useSyncExternalStore(desk.subscribe, desk.get);
  const [words, setWords] = useState('');
  const [isExact, setExact] = useState(false);
  const [found, setFound] = useState<{ hits: Hit[]; took: number }>();

  // 読み終わる前でも、読んだ所までを見せる
  useEffect(() => {
    const later = setTimeout(async () => {
      const began = performance.now();
      const hits = await desk.find(words, !isExact);
      if (hits !== undefined) setFound({ hits, took: performance.now() - began });
    }, 80);
    return () => clearTimeout(later);
  }, [words, isExact, read, unsaved]);

  const hits = found?.hits ?? [];
  const files = Map.groupBy(hits.slice(0, SHOWN), ({ path }) => path);
  return (
    <div className="search">
      <SearchField
        id="words"
        aria-label="フォルダーの中から探す言葉"
        placeholder="フォルダーの中から探す"
        value={words}
        onChange={({ currentTarget }) => setWords(currentTarget.value)}
      />
      <Choice type="checkbox" checked={isExact} onChange={setExact}>
        大文字と小文字を区別する
      </Choice>
      <p role="status" id="count">
        {words !== '' &&
          found !== undefined &&
          `${hits.length} か所（${found.took.toFixed(0)} ミリ秒）${hits.length > SHOWN ? `、はじめの ${SHOWN} か所を表示` : ''}`}
      </p>
      {[...files].map(([path, lines]) => (
        <section key={path} aria-label={path}>
          <h2>{path}</h2>
          <ul>
            {lines.map(({ line, column, length, text }) => (
              <li key={`${line}:${column}`}>
                <Button
                  emphasis="quiet"
                  size="s"
                  onClick={() => void desk.openFile(path, { line, column, length })}
                >
                  <code>
                    {line}: <Highlight query={words}>{text.trim()}</Highlight>
                  </code>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
