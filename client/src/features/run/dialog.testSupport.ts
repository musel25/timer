export function mockNativeDialog() {
  if (typeof HTMLDialogElement.prototype.showModal === 'function') return;
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { value(this: HTMLDialogElement) { this.setAttribute('open', ''); } },
    close: { value(this: HTMLDialogElement) { this.removeAttribute('open'); } },
  });
}
