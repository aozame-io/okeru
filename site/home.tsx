/** @jsxImportSource preact */
/** パッケージのトップページ。文と行き先は docs/ の index.md の頭にある。@najimu/docs が描く形に、大きい絵を足したもの */
import type { SiteTools, StaticPageProps } from '@najimu/docs';
import { ButtonLink } from '@najimu/ui/preact';
import { Fragment } from 'preact';
import { renderToString } from 'preact-render-to-string';

import { ENGLISH, JAPANESE } from './locales';

/** docs/ の index.md に自分たちで書いたもの。tests/guide.test.ts が見る */
type Home = {
  hero: {
    name: string;
    text: string;
    tagline: string;
    actions: { theme: 'brand' | 'alt'; text: string; link: string }[];
  };
  features: { title: string; details: string; link: string }[];
};

/** `<wbr>` は、折り返してよい所 */
const breakable = (text: string) =>
  text.split('<wbr>').map((part, i) => (
    <Fragment key={part}>
      {i === 0 ? null : <wbr />}
      {part}
    </Fragment>
  ));

const written = (html: string, className: string) => (
  // oxlint-disable-next-line react/no-danger -- ビルドのときに、docs/ から作った HTML
  <div class={className} dangerouslySetInnerHTML={{ __html: html }} />
);

export function drawPackageHome(
  { base, path, language, data, body }: StaticPageProps,
  { render }: SiteTools,
): string {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 上の Home に書いたとおり
  const { hero, features } = data as Home;
  const hrefOf = (link: string): string => base + link.slice(1);
  const { webview } = (language === 'ja' ? JAPANESE : ENGLISH).picture;
  return renderToString(
    <>
      <div class="g-hero">
        <header class="g-wide">
          <h1 class="g-name">
            <span class="g-logo">
              <img src={`${base}images/icon.svg`} alt="" />
            </span>
            {hero.name}
          </h1>
          <p class="g-big">{breakable(hero.text)}</p>
          <p class="g-lead">{hero.tagline}</p>
          <div class="g-actions">
            {hero.actions.map(({ theme, text, link }) => (
              <ButtonLink
                key={link}
                size="l"
                emphasis={theme === 'brand' ? 'strong' : 'normal'}
                href={hrefOf(link)}
              >
                {text}
              </ButtonLink>
            ))}
          </div>
        </header>
      </div>
      {path.endsWith('webview/') ? (
        <div class="g-wide okeru-shot">
          <img src={`${base}images/window.png`} alt={webview.alt} />
        </div>
      ) : (
        written(render('<Film />'), 'g-wide okeru-shot')
      )}
      <ul class="g-wide g-features">
        {features.map(({ title, details, link }) => (
          <li key={title}>
            <h2>
              <a href={hrefOf(link)}>{title}</a>
            </h2>
            <p>{details}</p>
          </li>
        ))}
      </ul>
      <div class="g-wide">{written(body, 'g-article g-below')}</div>
    </>,
  );
}
