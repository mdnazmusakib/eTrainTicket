// Beginner version: hides emails and phone numbers in a text.
// Problem: an error object goes out as it is, with all its inner data. Other long
// numbers (NID), tokens and database passwords are also still there.
function hide(text) {
  let result = text;
  result = result.replace(/\S+@\S+/g, '[email]');
  result = result.replace(/01\d{9}/g, '[number]');
  return result;
}

function logError(text, error) {
  if (error) {
    console.error(hide(text), error);
  } else {
    console.error(hide(text));
  }
}

module.exports = { logError };
