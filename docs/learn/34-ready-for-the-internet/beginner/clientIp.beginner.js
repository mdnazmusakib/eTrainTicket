// Beginner version: believes the header of everybody.
// Problem: a visitor can write any address into it, and is then never blocked.
function clientIp(req, res, next) {
  const header = req.headers['x-forwarded-for'];

  if (header) {
    req.clientIp = header.split(',')[0].trim();
  } else {
    req.clientIp = req.socket.remoteAddress;
  }

  next();
}

module.exports = { clientIp };
