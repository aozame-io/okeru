/** サイトの中のアドレス。Astro の BASE_URL は、設定によって終わりの / があったり無かったりする */
export const link = (path: string): string =>
  `${import.meta.env.BASE_URL.replace(/\/$/u, '')}/${path}`;
