const { z } = require('zod');

const { PNR_PATTERN } = require('../lib/pnr');
const { text } = require('./fields');

const pnrSchema = z.strictObject({
  pnr: text().regex(
    PNR_PATTERN,
    'has 10 letters and numbers, without 0, 1, I and O',
  ),
});

module.exports = { pnrSchema };
