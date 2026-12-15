/**
 * Leaves our website, for example for the payment page of another company.
 *
 * WHY an own file: the test browser cannot leave a page, so tests replace it.
 *
 * @param {string} url
 */
export function goTo(url) {
  window.location.assign(url);
}
