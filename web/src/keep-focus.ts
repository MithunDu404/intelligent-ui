/** After something with the keyboard focus has gone from the page, moves the focus to the element with this id. */
export function keepFocus(id: string) {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body || !document.activeElement) document.getElementById(id)?.focus({ preventScroll: true });
  });
}
