import LoadState from '../../components/LoadState';
import RecentSearches from '../search/RecentSearches';
import SearchForm from '../search/SearchForm';
import { useTravelInfo } from '../search/useTravelInfo';
import BackendStatus from './BackendStatus';

/** The first page a visitor sees: the train search. */
export default function HomePage() {
  const { info, error } = useTravelInfo();

  return (
    <>
      <h1 className="text-2xl font-bold">Train tickets, made simple</h1>
      <p className="mt-2">Where do you want to go?</p>
      {info ? (
        <>
          <SearchForm info={info} />
          <RecentSearches info={info} />
        </>
      ) : (
        <LoadState error={error} />
      )}
      <BackendStatus />
    </>
  );
}
