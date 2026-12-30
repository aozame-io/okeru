/** What a page says of its menus and its tray. */
export type MenuLine = {
  /** What it says. */
  label?: string;
  /** Such as `CmdOrCtrl+N`. */
  key?: string;
  /** What the system does itself. It is in English, unless there is a label. */
  role?:
    | 'close'
    | 'copy'
    | 'cut'
    /** Words in the page, as with the keys for it. */
    | 'find'
    | 'fullscreen'
    | 'minimize'
    | 'paste'
    | 'quit'
    | 'redo'
    | 'selectAll'
    | 'separator'
    | 'undo';
  /** With this there is a mark at it, or a place for one. */
  checked?: boolean;
  disabled?: boolean;
  /** The lines of a menu in the menu. */
  items?: readonly MenuLine[];
  onClick?: () => void;
};
export type Tray = {
  /** Shown when the mouse is on the picture. */
  tooltip?: string;
  /** The way to a PNG picture in the app, such as `/tray.png`. Without it, it is the icon of the app. */
  icon?: string;
  /** On a Mac: the picture is a form in black, and has the colour that the others have. */
  isTemplate?: boolean;
  items?: readonly MenuLine[];
  /** The app goes on when its last window is closed. The picture brings the window back. */
  staysOpen?: boolean;
  /** The window comes to the front, too. Not on Linux, where a click opens the menu. */
  onClick?: () => void;
};
