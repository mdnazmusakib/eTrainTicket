import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { authorizedRequest } from '../../api/session';
import Button from '../../components/Button';
import FormCard from '../../components/FormCard';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import TextField from '../../components/TextField';
import { useApi } from '../../hooks/useApi';
import { cleanPnr, isPnr } from '../../lib/pnr';
import CheckResult from './CheckResult';

/**
 * "Is this ticket real?" (R19). The PNR is a part of the address, so the QR code
 * of a ticket opens this page and the check starts by itself.
 */
export default function VerifyTicketPage() {
  const [params, setParams] = useSearchParams();
  const pnr = cleanPnr(params.get('pnr') ?? '');
  const { data, error, reload } = useApi(
    isPnr(pnr) ? `/tickets/${pnr}` : null,
    authorizedRequest,
  );
  const [hasWrongForm, setHasWrongForm] = useState(pnr !== '' && !isPnr(pnr));

  function handleSubmit(event) {
    event.preventDefault();
    const typed = cleanPnr(new FormData(event.currentTarget).get('pnr'));

    setHasWrongForm(!isPnr(typed));
    if (!isPnr(typed)) {
      return;
    }
    if (typed === pnr) {
      // The same address changes nothing, but the ticket may have changed.
      reload();
    } else {
      setParams({ pnr: typed });
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <PageHeading>Verify ticket</PageHeading>
      <p className="mt-2">
        Find out if a ticket is real. Type the PNR, or scan the QR code of the
        ticket with the camera of your phone.
      </p>
      <FormCard as="form" onSubmit={handleSubmit} className="mt-4">
        <TextField
          // Another PNR in the address, for example after "back", fills the field.
          key={pnr}
          label="PNR"
          name="pnr"
          defaultValue={pnr}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          hint="10 letters and numbers, for example K7M2XW9QTB"
          error={
            hasWrongForm
              ? 'A PNR has 10 letters and numbers. It never has 0, 1, I or O.'
              : undefined
          }
        />
        <Button type="submit" className="mt-6 w-full">
          Verify ticket
        </Button>
      </FormCard>
      {!hasWrongForm && isPnr(pnr) && (
        <>
          {/* Never an old "real" next to a new problem. */}
          {(error || !data) && <LoadState error={error} onRetry={reload} />}
          {data && !error && <CheckResult pnr={pnr} {...data} />}
        </>
      )}
    </div>
  );
}
