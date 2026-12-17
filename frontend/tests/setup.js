// Runs before every test file.
import { TextEncoder } from 'node:util';

// Adds readable checks such as toBeInTheDocument().
import '@testing-library/jest-dom';

// WHY: every real browser has TextEncoder and react-router needs it, but the
// simulated browser (jsdom) does not provide it. Node has the same class.
global.TextEncoder = TextEncoder;

// The simulated browser knows <dialog>, but not how to open it.
HTMLDialogElement.prototype.showModal ??= function showModal() {
  this.open = true;
};
