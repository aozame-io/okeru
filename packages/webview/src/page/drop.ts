/**
 * Files that are dragged into a window on Linux. The web view there tells the page of a drop and leaves out the files
 * (`host/src/exchange/drag.rs`), except for a field for files. So while files are over the window, a field that nobody sees lies over all of
 * the page. The page gets the events that it would have had, with the files that the field was given.
 */
const FIELD = `all: initial; position: fixed; inset: 0; width: 100vw; height: 100vh; opacity: 0; z-index: ${String(2 ** 31 - 1)}`;

/** The innermost of what is at a place, also in a component that keeps its parts to itself. */
function at(x: number, y: number, field: Element, root: DocumentOrShadowRoot = document): Element {
  const found = root.elementsFromPoint(x, y).find((element) => element !== field);
  const inside = found?.shadowRoot;
  if (inside && inside !== root && inside.elementsFromPoint(x, y).length > 0)
    return at(x, y, field, inside);
  return found ?? document.documentElement;
}
const isField = (element: Element): boolean =>
  element instanceof HTMLInputElement && element.type === 'file';
function carrying(files: Iterable<File>): DataTransfer {
  const data = new DataTransfer();
  [...files].forEach((file) => {
    data.items.add(file);
  });
  return data;
}

/** Until they are dropped, a page knows only that there are files. */
const unknown = (): DataTransfer => carrying([new File([], '')]);

let end = (): void => undefined;

function begin(): void {
  end();
  const field = document.createElement('input');
  field.type = 'file';
  field.multiple = true;
  field.style.cssText = FIELD;
  // Nothing outside of a dialog that is open can be under the mouse
  ([...document.querySelectorAll('dialog:modal')].at(-1) ?? document.documentElement).append(field);
  let over: Element | undefined;
  let last = new DragEvent('drag');
  let isWanted = false;
  let parts = 0;
  /** Whether the page has taken it, for which it stops what would happen otherwise. */
  const say = (type: string, to: Element, data: DataTransfer, from?: Element): boolean => {
    const { clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey } = last;
    const place = { clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey };
    const how = { bubbles: true, composed: true, cancelable: type !== 'dragleave' };
    const event = new DragEvent(type, {
      ...place,
      ...how,
      relatedTarget: from ?? null,
      dataTransfer: data,
    });
    return !to.dispatchEvent(event);
  };
  const moveTo = (next: Element | undefined): void => {
    if (next === over) return;
    const before = over;
    over = next;
    if (next !== undefined) say('dragenter', next, unknown(), before);
    if (before?.isConnected === true) say('dragleave', before, unknown(), next);
  };
  const onDrag = (event: DragEvent): void => {
    if (!event.isTrusted) return;
    const below = at(event.clientX, event.clientY, field);
    // A field of the page itself gets its files without help
    field.style.pointerEvents = isField(below) ? 'none' : 'auto';
    if (event.target !== field) {
      if (event.type === 'drop') end();
      return;
    }
    event.stopImmediatePropagation();
    // The field has parts, and tells of each that the mouse goes into and out of
    if (event.type === 'dragenter') {
      parts += 1;
      return;
    }
    if (event.type === 'dragleave') {
      parts -= 1;
      if (parts > 0) return;
      moveTo(undefined);
      if (!isField(below)) end();
      return;
    }
    last = event;
    if (event.type === 'dragover') {
      moveTo(isField(below) ? undefined : below);
      isWanted = over !== undefined && say('dragover', over, unknown());
    }
    // The field takes the files when nobody stops it
    if (isWanted) return;
    event.preventDefault();
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'none';
    if (event.type === 'drop') end();
  };
  const onGiven = (event: Event): void => {
    if (event.target !== field) return;
    event.stopImmediatePropagation();
    if (event.type !== 'change') return;
    const files = carrying(field.files ?? []);
    end();
    if (over !== undefined) say('drop', over, files);
  };
  const listening = new AbortController();
  const how = { capture: true, signal: listening.signal };
  (['dragenter', 'dragover', 'dragleave', 'drop'] as const).forEach((type) =>
    addEventListener(type, onDrag, how),
  );
  ['input', 'change'].forEach((type) => addEventListener(type, onGiven, how));
  end = () => {
    listening.abort();
    field.remove();
  };
}
/** The window says it when files come from elsewhere. */
export const okeruDrag = begin;
