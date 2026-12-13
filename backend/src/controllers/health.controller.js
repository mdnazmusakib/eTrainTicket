/**
 * Tells the caller that the API process is running and can answer requests.
 *
 * WHY no service or repository: there is no business rule and no data here.
 * WHY so little detail: this endpoint is public, so it must not reveal
 * versions, uptime or environment values.
 *
 * @param {import('express').Request} req - Not used; Express always passes it first.
 * @param {import('express').Response} res - Used to send the answer.
 * @returns {void}
 */
function getHealth(req, res) {
  res.status(200).json({ status: 'ok' });
}

module.exports = { getHealth };
