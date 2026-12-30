/** What a notification says, the same from the page and from the server. */
export type NoticeMessage = {
  title: string;
  body?: string;
  /** The page a press on it opens: `/inbox`, or a whole address. Left out, it is the first page. */
  open?: string;
  /** A picture beside the text. Safari shows the icon of the app instead. */
  icon?: string;
  /** A large picture under the text. Only Chrome, Edge and their like show it. */
  image?: string;
  /** The number on the icon of the app. 0 takes it away. */
  badge?: number;
  /** A notification takes the place of the one before with the same tag. */
  tag?: string;
  /** Without a sound. */
  silent?: boolean;
  /** Up to two, each with the page it opens. Not every browser shows them. */
  buttons?: readonly { title: string; open: string }[];
};
