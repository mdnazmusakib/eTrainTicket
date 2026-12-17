/**
 * The payment service shurjoPay.
 */
function createShurjopayGateway({
  baseUrl,
  username,
  password,
  prefix,
  websiteUrl,
  timeoutMs = 10000,
}) {
  // Asks shurjoPay for a payment page.
  async function createSession(session) {
    const loginResponse = await fetch(baseUrl + '/api/get_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username, password: password }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!loginResponse.ok) {
      throw new Error('shurjoPay answered ' + loginResponse.status);
    }
    const login = await loginResponse.json();
    if (!login.token) {
      throw new Error('shurjoPay does not accept us: ' + login.message);
    }

    const back = websiteUrl + '/api/payments/' + session.tranId + '/return';
    const response = await fetch(baseUrl + '/api/secret-pay', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + login.token,
      },
      body: JSON.stringify({
        prefix: prefix,
        token: login.token,
        store_id: login.store_id,
        return_url: back + '/success',
        cancel_url: back + '/cancelled',
        order_id: session.tranId,
        amount: session.amountPaisa / 100,
        currency: 'BDT',
        customer_name: session.customer.name,
        customer_email: session.customer.email,
        customer_phone: session.customer.phone,
        customer_address: 'Online ticket',
        customer_city: 'Dhaka',
        customer_country: 'Bangladesh',
        client_ip: session.customer.ip,
        value1: session.productName,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error('shurjoPay answered ' + response.status);
    }
    const answer = await response.json();
    if (!answer.checkout_url) {
      throw new Error('shurjoPay gives no page: ' + answer.message);
    }
    const pageHost = new URL(answer.checkout_url).hostname;
    if (
      pageHost !== new URL(baseUrl).hostname &&
      !pageHost.endsWith('.shurjopayment.com')
    ) {
      throw new Error('This is not a page of shurjoPay');
    }
    return { url: answer.checkout_url, reference: answer.sp_order_id };
  }

  // Asks shurjoPay what has become of a payment.
  async function findResult(payment) {
    const loginResponse = await fetch(baseUrl + '/api/get_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username, password: password }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!loginResponse.ok) {
      throw new Error('shurjoPay answered ' + loginResponse.status);
    }
    const login = await loginResponse.json();
    if (!login.token) {
      throw new Error('shurjoPay does not accept us: ' + login.message);
    }

    const response = await fetch(baseUrl + '/api/verification', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + login.token,
      },
      body: JSON.stringify({ order_id: payment.reference }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error('shurjoPay answered ' + response.status);
    }
    const order = (await response.json())[0];
    if (!order.order_id) {
      throw new Error('shurjoPay does not know the order: ' + order.message);
    }

    if (order.sp_code === '1000') {
      return {
        status: 'PAID',
        tranId: order.customer_order_id,
        valId: order.order_id,
        amountPaisa: Math.round(Number(order.amount) * 100),
        currency: order.currency,
        isRisky: false,
      };
    } else if (order.sp_code === '1001') {
      return { status: 'FAILED' };
    } else if (order.sp_code === '1002' || order.sp_code === '1061') {
      return { status: 'CANCELLED' };
    } else if (order.sp_code === '1068') {
      return { status: 'NOT_TRIED' };
    } else {
      return { status: 'PENDING' };
    }
  }

  return { createSession, findResult };
}

module.exports = { createShurjopayGateway };
