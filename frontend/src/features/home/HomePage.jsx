import { Link } from 'react-router';

import LoadState from '../../components/LoadState';
import { useAuth } from '../../context/AuthContext';
import RecentSearches from '../search/RecentSearches';
import SearchForm from '../search/SearchForm';
import { useTravelInfo } from '../search/useTravelInfo';
import BackendStatus from './BackendStatus';
import PageHeading from '../../components/PageHeading';

/** The search form and the last searches of the user. */
function TrainSearch() {
  const { info, error } = useTravelInfo();

  if (!info) {
    return <LoadState error={error} />;
  }
  return (
    <>
      <p className="mt-2">Where do you want to go?</p>
      <SearchForm info={info} />
      <RecentSearches info={info} />
    </>
  );
}

/** What a guest sees, because the search needs a login (R2.2). */
function LoginPrompt() {
  return (
    <>
      <p className="mt-2">Please log in to search for trains and seats.</p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Link
          to="/login"
          className="rounded-md bg-emerald-800 px-4 py-2 font-medium text-white"
        >
          Log in to search
        </Link>
        <Link to="/register" className="text-emerald-800 underline">
          Create an account
        </Link>
      </div>
      <p className="mt-6">
        You can read the{' '}
        <Link to="/trains" className="text-emerald-800 underline">
          timetable of every train
        </Link>{' '}
        without an account.
      </p>
    </>
  );
}

/** The first page a visitor sees: the train search, or the way to it. */
export default function HomePage() {
  const { status, user } = useAuth();

  return (
    <>
      <PageHeading>Train tickets, made simple</PageHeading>
      {/* While the login is checked, neither of them: a wrong one would flash up. */}
      {status === 'guest' && <LoginPrompt />}
      {/* The key makes React start again for another user, so lists never mix. */}
      {status === 'loggedIn' && <TrainSearch key={user.id} />}
      <BackendStatus />
    </>
  );
}
