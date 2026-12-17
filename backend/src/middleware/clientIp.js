const { createHash, timingSafeEqual } = require('node:crypto');
const { isIP } = require('node:net');

const SECRET_HEADER = 'x-origin-secret';

const toHash = (text) => createHash('sha256').update(text).digest();

/**
 * Finds the address of the visitor and saves it as req.clientIp (R15.2).
 *
 * Online, Vercel and Render stand between the visitor and us, so the connection
 * has their address, the same one for everybody. Vercel writes the real address
 * into X-Forwarded-For.
 *
 * WHY a secret: anybody can send this header directly to Render, with a new
 * invented address each time, and no limit would ever stop them. Only Vercel knows
 * the secret. Requests without it share the address of their connection.
 *
 * WHY not "trust proxy" of Express: it only counts the servers on the way, and
 * cannot see whether a request came through Vercel.
 *
 * @param {string | null} originSecret null on a PC, where nobody stands in between
 * @returns {import('express').RequestHandler}
 */
function createClientIp(originSecret) {
  const expected = originSecret && toHash(originSecret);

  /** Compares hashes, because timingSafeEqual needs the same length. */
  const isFromWebsite = (req) => {
    const sent = req.get(SECRET_HEADER);
    return Boolean(expected && sent && timingSafeEqual(toHash(sent), expected));
  };

  return (req, res, next) => {
    // Vercel replaces the header of the visitor. Servers after it only add their
    // own address at the end, so the first one is the visitor.
    const [first] = (req.get('X-Forwarded-For') ?? '').split(',');
    const visitor = first.trim();

    req.clientIp =
      isFromWebsite(req) && isIP(visitor) ? visitor : req.socket.remoteAddress;
    next();
  };
}

module.exports = { createClientIp };
