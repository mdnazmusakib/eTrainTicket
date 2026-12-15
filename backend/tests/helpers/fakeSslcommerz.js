const http = require('node:http');

const STORE = { id: 'fake-store', password: 'fake-store-password' };

/** The longest texts that SSLCommerz takes (documentation v4). */
const REQUIRED_FIELDS = {
  total_amount: 13,
  currency: 3,
  tran_id: 30,
  product_category: 50,
  success_url: 255,
  fail_url: 255,
  cancel_url: 255,
  cus_name: 50,
  cus_email: 50,
  cus_add1: 50,
  cus_city: 50,
  cus_postcode: 30,
  cus_country: 50,
  cus_phone: 20,
  shipping_method: 50,
  product_name: 255,
  product_profile: 100,
};

/**
 * Plays the server of SSLCommerz, as its documentation v4 describes it. It is a
 * real HTTP server, so the tests also check addresses, forms and timeouts.
 *
 * @returns {Promise<{
 *   url: string,
 *   sessions: Record<string, string>[] what our server has sent
 *   calls: string[] the paths that were asked
 *   addTry: (tranId: string, change?: object) => void the user tries to pay
 *   failWith: (answer: ((res: import('node:http').ServerResponse) => void) | null) => void
 *   close: () => Promise<void>,
 * }>}
 */
async function startFakeSslcommerz() {
  const sessions = [];
  const calls = [];
  const tries = [];
  let broken = null;

  function createSession(form) {
    const wrong = Object.entries(REQUIRED_FIELDS).find(
      ([name, max]) => !form[name] || form[name].length > max,
    );
    if (wrong) {
      return { status: 'FAILED', failedreason: `Invalid ${wrong[0]}` };
    }
    sessions.push(form);
    return {
      status: 'SUCCESS',
      failedreason: '',
      sessionkey: 'F298BC45B0688E02768900C4F6B28C8B',
      GatewayPageURL: `${url}/gwprocess/v4/gw.php?Q=PAY&tran=${form.tran_id}`,
    };
  }
  function findTries(tranId) {
    const element = tries.filter((one) => one.tran_id === tranId);
    return { APIConnect: 'DONE', no_of_trans_found: element.length, element };
  }
  function validate(valId) {
    const found = tries.find((one) => one.val_id === valId);
    return found?.status.startsWith('VALID')
      ? { ...found, APIConnect: 'DONE' }
      : { status: 'INVALID_TRANSACTION', APIConnect: 'DONE' };
  }

  const server = http.createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://fake');
    let body = '';
    for await (const part of req) body += part;
    const input = Object.fromEntries(
      req.method === 'POST' ? new URLSearchParams(body) : searchParams,
    );
    calls.push(pathname);
    if (broken) {
      broken(res);
      return;
    }
    const send = (answer) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(answer));
    };
    const isOurs =
      input.store_id === STORE.id && input.store_passwd === STORE.password;

    if (pathname === '/gwprocess/v4/api.php') {
      send(
        isOurs
          ? createSession(input)
          : { status: 'FAILED', failedreason: 'Store Credential Error' },
      );
    } else if (!isOurs) {
      send({ APIConnect: 'FAILED' });
    } else if (pathname === '/validator/api/merchantTransIDvalidationAPI.php') {
      send(findTries(input.tran_id));
    } else if (pathname === '/validator/api/validationserverAPI.php') {
      send(validate(input.val_id));
    } else {
      res.statusCode = 404;
      res.end('<html>Not found</html>');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;

  return {
    url,
    sessions,
    calls,
    addTry(tranId, change) {
      const session = sessions.find((one) => one.tran_id === tranId);
      tries.push({
        tran_id: tranId,
        val_id: `val-${tries.length + 1}-${tranId}`,
        status: 'VALID',
        amount: session?.total_amount,
        currency: 'BDT',
        currency_type: session?.currency,
        currency_amount: session?.total_amount,
        risk_level: '0',
        risk_title: 'Safe',
        ...change,
      });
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

module.exports = { STORE, startFakeSslcommerz };
