import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

/**
 * A button that shows and hides a part of the page, for example a menu. It closes
 * with Escape, with a click or the Tab key to another place, and on every new page.
 *
 * @returns {{
 *   isOpen: boolean,
 *   toggle: () => void,
 *   areaRef: import('react').RefObject<HTMLElement>,
 *   buttonRef: import('react').RefObject<HTMLButtonElement>,
 * }} areaRef = the element around the button and the part that it shows
 */
export function useDisclosure() {
  const { key } = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [lastKey, setLastKey] = useState(key);
  const areaRef = useRef(null);
  const buttonRef = useRef(null);

  // WHY not in an effect: then the new page would first appear with the open menu.
  // React allows this for a value that depends on an older render.
  if (key !== lastKey) {
    setLastKey(key);
    setIsOpen(false);
  }

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setIsOpen(false);
        // The focused link disappears, so the keyboard needs a place.
        buttonRef.current?.focus();
      }
    }
    function closeFromOutside(event) {
      if (!areaRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeFromOutside);
    document.addEventListener('focusin', closeFromOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeFromOutside);
      document.removeEventListener('focusin', closeFromOutside);
    };
  }, [isOpen]);

  return { isOpen, toggle: () => setIsOpen(!isOpen), areaRef, buttonRef };
}
