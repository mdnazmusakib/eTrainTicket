// Runs before every test file.
import { TextEncoder } from 'node:util';

// Adds readable checks such as toBeInTheDocument().
import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// How long findBy... and waitFor look for something. WHY not the normal 1 second: when
// the PC is busy, a page can need longer. They stop as soon as they find it, so a good
// test is not slower.
configure({ asyncUtilTimeout: 5_000 });

// WHY: every real browser has TextEncoder and react-router needs it, but the
// simulated browser (jsdom) does not provide it. Node has the same class.
global.TextEncoder = TextEncoder;

// The simulated browser knows <dialog>, but not how to open it.
HTMLDialogElement.prototype.showModal ??= function showModal() {
  this.open = true;
};
