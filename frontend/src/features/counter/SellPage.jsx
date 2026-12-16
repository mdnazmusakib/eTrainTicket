import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import SearchForm from '../search/SearchForm';
import { useTravelInfo } from '../search/useTravelInfo';

/** The first step of a sale at the counter: where does the customer go? (R1.8) */
export default function SellPage() {
  const { info, error } = useTravelInfo();

  if (!info) {
    return <LoadState error={error} />;
  }
  return (
    <>
      <PageHeading>Sell tickets</PageHeading>
      <p className="mt-2 max-w-md">
        Choose the train and the seats, and take the cash. There is no service
        charge at the counter.
      </p>
      <SearchForm info={info} />
    </>
  );
}
