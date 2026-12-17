/**
 * Connects the open tabs of this website. A message goes to all other tabs of
 * this browser, but not to the tab that sends it. It never leaves this PC.
 *
 * WHY no replacement for very old browsers: without the messages, a tab notices
 * the logout at its next request, because the backend refuses its token.
 *
 * @param {{ onLogin: () => void, onLogout: () => void }} listeners - Called when it happened in another tab.
 * @returns {{ tell: (message: 'login' | 'logout') => void, close: () => void }}
 */
export function connectOtherTabs({ onLogin, onLogout }) {
  if (!window.BroadcastChannel) {
    return { tell() {}, close() {} };
  }

  const channel = new BroadcastChannel('etrainticket-login');
  channel.onmessage = ({ data }) => {
    if (data === 'login') {
      onLogin();
    } else if (data === 'logout') {
      onLogout();
    }
  };

  return {
    tell: (message) => channel.postMessage(message),
    close: () => channel.close(),
  };
}
