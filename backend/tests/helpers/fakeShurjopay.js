const http = require('node:http');

const MERCHANT = {
  username: 'fake-merchant',
  password: 'fake-merchant-password',
  prefix: 'FAK',
};
const TOKEN = 'fake-token';

const REQUIRED_FIELDS = [
  'prefix',
  'token',
  'return_url',
  'cancel_url',
  'store_id',
  'amount',
  'order_id',
  'currency',
  'customer_name',
  'customer_address',
  'customer_email',
  'customer_phone',
  'customer_city',
  // Not in the list of the documentation, but the sandbox fails without it.
  'client_ip',
];

/**
 * Plays the server of shurjoPay. The answers are copied from its real sandbox
 * (2026-12-15), because some of them are different from its documentation.
 *
 * @returns {Promise<{
 *   url: string,
 *   sessions: object[] what our server has sent
 *   finish: (tranId: string, code: string, change?: object) => void the user has done something on the payment page
 *   failWith: (answer: ((res: import('node:http').ServerResponse) => void) | null) => void
 *   close: () => Promise<void>,
 * }>}
 */
async function startFakeShurjopay() {
  const sessions = [];
  const orders = new Map();
  let broken = null;

  function pay(input, token) {
    const isComplete = REQUIRED_FIELDS.every((name) => input[name]);
    if (token !== `Bearer ${TOKEN}` || !isComplete) {
      return { sp_code: '1064', message: 'Unauthorized' };
    }
    sessions.push(input);
    const id = `${input.prefix}${String(sessions.length).padStart(13, '0')}`;
    orders.set(id, {
      order_id: id,
      currency: input.currency,
      amount: input.amount.toFixed(4),
      recived_amount: null,
      customer_order_id: input.order_id,
      sp_code: '1068',
      sp_message: 'initiated',
    });
    return {
      checkout_url: `${url}/spaycheckout/?token=${TOKEN}&order_id=${id}`,
      sp_order_id: id,
      customer_order_id: input.order_id,
      transactionStatus: 'Initiated',
    };
  }

  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    if (broken) {
      broken(res);
      return;
    }
    const input = JSON.parse(body);
    const { authorization } = req.headers;
    const answers = {
      '/api/get_token': () =>
        input.username === MERCHANT.username &&
        input.password === MERCHANT.password
          ? { token: TOKEN, store_id: 1, sp_code: '200', expires_in: 900 }
          : { sp_code: '1064', message: 'Unauthorized' },
      '/api/secret-pay': () => pay(input, authorization),
      '/api/verification': () => [
        orders.get(input.order_id) ?? {
          sp_code: '1011',
          message: 'Please check your order id',
        },
      ],
    };
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(answers[req.url]()));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;

  return {
    url,
    sessions,
    finish(tranId, code, change) {
      const order = [...orders.values()].find(
        (one) => one.customer_order_id === tranId,
      );
      // Really: a failed payment also has a "received amount".
      Object.assign(order, { sp_code: code, recived_amount: order.amount });
      Object.assign(order, change);
    },
    failWith(answer) {
      broken = answer;
    },
    close() {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

module.exports = { MERCHANT, startFakeShurjopay };
