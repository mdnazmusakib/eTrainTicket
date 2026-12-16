const { z } = require('zod');

const { FEEDBACK_TEXT_LENGTH } = require('../config/business');
const { idText, text } = require('./fields');
const { trainNumberSchema } = require('./travel.validator');

/** An empty field of the form means "not filled in". */
const optionalText = text()
  .trim()
  .max(FEEDBACK_TEXT_LENGTH, `may have at most ${FEEDBACK_TEXT_LENGTH} letters`)
  // PostgreSQL cannot save this sign. Without the rule, the answer would be 500.
  .refine((value) => !value.includes('\0'), 'has a sign that is not allowed')
  .transform((value) => value || undefined)
  .optional();

const feedbackSchema = z
  .strictObject({
    stars: z
      .int('must be 1 to 5 stars')
      .min(1, 'must be 1 to 5 stars')
      .max(5, 'must be 1 to 5 stars')
      .optional(),
    review: optionalText,
    complaint: optionalText,
  })
  .refine(
    ({ stars, review, complaint }) => Boolean(stars ?? review ?? complaint),
    { path: ['stars'], message: 'choose stars, or write something' },
  );

/** "after" = the last feedback that the page already has. */
const feedbackListSchema = z.strictObject({
  complaints: z.literal('true', 'must be true').optional(),
  train: trainNumberSchema.shape.number.optional(),
  after: idText.optional(),
});

module.exports = { feedbackListSchema, feedbackSchema };
