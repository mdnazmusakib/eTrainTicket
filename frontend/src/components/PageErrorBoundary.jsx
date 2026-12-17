import { Component } from 'react';

/**
 * Shows a message and a button when a page cannot be opened.
 *
 * WHY this happens: each page is an own file, and its name changes with every new
 * version of the website. A tab that has been open since yesterday asks for a file
 * that is gone. Without this, the whole screen would be empty.
 *
 * WHY a class: React has no hook that catches the errors of other components.
 *
 * @extends {Component<{ path: string, children: import('react').ReactNode }>}
 */
export default class PageErrorBoundary extends Component {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  componentDidUpdate({ path }) {
    // The user has gone to another page, and that one may work.
    if (path !== this.props.path && this.state.hasFailed) {
      this.setState({ hasFailed: false });
    }
  }

  render() {
    if (!this.state.hasFailed) {
      return this.props.children;
    }
    return (
      <div role="alert">
        <h1 className="text-2xl font-bold">This page could not be opened</h1>
        <p className="mt-2">
          Maybe there is a new version of the website. Please reload the page.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 min-h-11 cursor-pointer rounded-md bg-emerald-800 px-4 py-2 font-medium text-white hover:bg-emerald-900"
        >
          Reload
        </button>
      </div>
    );
  }
}
