/**
 * The payment service SSLCommerz.
 */
function createSslcommerzGateway({
  baseUrl,
  storeId,
  storePassword,
  websiteUrl,
  timeoutMs = 10000,
}) {
  // Asks SSLCommerz for a payment page.
  async function createSession(session) {
    const back = websiteUrl + '/api/payments/' + session.tranId;

    const form = new URLSearchParams();
    form.append('store_id', storeId);
    form.append('store_passwd', storePassword);
    form.append('tran_id', session.tranId);
    form.append('total_amount', (session.amountPaisa / 100).toFixed(2));
    form.append('currency', 'BDT');
    form.append('success_url', back + '/return/success');
    form.append('fail_url', back + '/return/failed');
    form.append('cancel_url', back + '/return/cancelled');
    if (!websiteUrl.startsWith('http://localhost')) {
      form.append('ipn_url', back + '/message');
    }
    form.append('cus_name', session.customer.name.slice(0, 50));
    if (session.customer.email.length <= 50) {
      form.append('cus_email', session.customer.email);
    } else {
      form.append('cus_email', 'no-email@example.com');
    }
    form.append('cus_phone', session.customer.phone);
    form.append('cus_add1', 'Online ticket');
    form.append('cus_city', 'Dhaka');
    form.append('cus_postcode', '1000');
    form.append('cus_country', 'Bangladesh');
    form.append('product_name', session.productName);
    form.append('product_category', 'train ticket');
    form.append('product_profile', 'non-physical-goods');
    form.append('shipping_method', 'NO');
    form.append('emi_option', '0');

    const response = await fetch(baseUrl + '/gwprocess/v4/api.php', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error('SSLCommerz answered ' + response.status);
    }
    const answer = await response.json();
    if (answer.status !== 'SUCCESS') {
      throw new Error('SSLCommerz gives no page: ' + answer.failedreason);
    }
    const pageHost = new URL(answer.GatewayPageURL).hostname;
    if (
      pageHost !== new URL(baseUrl).hostname &&
      !pageHost.endsWith('.sslcommerz.com')
    ) {
      throw new Error('The payment page is not from SSLCommerz');
    }
    return { url: answer.GatewayPageURL, reference: answer.sessionkey };
  }

  // Asks SSLCommerz what has become of a payment.
  async function findResult(payment) {
    const tranId = payment.tranId;
    const query = new URLSearchParams();
    query.append('tran_id', tranId);
    query.append('store_id', storeId);
    query.append('store_passwd', storePassword);
    query.append('format', 'json');
    const response = await fetch(
      baseUrl + '/validator/api/merchantTransIDvalidationAPI.php?' + query,
      { signal: AbortSignal.timeout(timeoutMs) },
    );
    if (!response.ok) {
      throw new Error('SSLCommerz answered ' + response.status);
    }
    const answer = await response.json();
    if (answer.APIConnect !== 'DONE') {
      throw new Error('SSLCommerz does not accept us: ' + answer.APIConnect);
    }

    const tries = answer.element || [];
    const paidTries = [];
    let isOpen = false;
    for (const one of tries) {
      if (one.status === 'VALID' || one.status === 'VALIDATED') {
        paidTries.push(one);
      } else if (
        one.status !== 'FAILED' &&
        one.status !== 'CANCELLED' &&
        one.status !== 'EXPIRED' &&
        one.status !== 'UNATTEMPTED'
      ) {
        isOpen = true;
      }
    }

    if (paidTries.length === 0) {
      if (isOpen) {
        return { status: 'PENDING' };
      }
      if (tries.length === 0) {
        return { status: 'NOT_TRIED' };
      }
      const last = tries[tries.length - 1].status;
      if (last === 'UNATTEMPTED') {
        return { status: 'NOT_TRIED' };
      }
      if (last === 'EXPIRED') {
        return { status: 'CANCELLED' };
      }
      return { status: last };
    }
    if (paidTries.length > 1) {
      console.error(
        'Payment ' + tranId + ' was paid ' + paidTries.length + ' times.',
      );
    }

    const query2 = new URLSearchParams();
    query2.append('val_id', paidTries[0].val_id);
    query2.append('store_id', storeId);
    query2.append('store_passwd', storePassword);
    query2.append('format', 'json');
    const response2 = await fetch(
      baseUrl + '/validator/api/validationserverAPI.php?' + query2,
      { signal: AbortSignal.timeout(timeoutMs) },
    );
    if (!response2.ok) {
      throw new Error('SSLCommerz answered ' + response2.status);
    }
    const money = await response2.json();
    if (money.status !== 'VALID' && money.status !== 'VALIDATED') {
      throw new Error('SSLCommerz does not confirm the money: ' + money.status);
    }
    return {
      status: 'PAID',
      tranId: money.tran_id,
      valId: money.val_id,
      amountPaisa: Math.round(Number(money.currency_amount) * 100),
      currency: money.currency_type,
      isRisky: money.risk_level !== '0',
    };
  }

  return { createSession, findResult };
}

module.exports = { createSslcommerzGateway };
