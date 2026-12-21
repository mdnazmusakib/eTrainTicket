import { Link } from 'react-router';

import Button from '../../components/Button';
import Card from '../../components/Card';
import Loading from '../../components/Loading';
import LoadState from '../../components/LoadState';
import { useAuth } from '../../context/AuthContext';
import RecentSearches from '../search/RecentSearches';
import SearchForm from '../search/SearchForm';
import { useTravelInfo } from '../search/useTravelInfo';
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
    <div className="mt-6 grid gap-4 md:grid-cols-3">
      <Card as="section" className="md:col-span-2">
        <h2 className="text-lg font-bold">Book a seat</h2>
        <p className="mt-1">Please log in to search for trains and seats.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button to="/login">Log in to search</Button>
          <Button to="/register" look="quiet">
            Create an account
          </Button>
        </div>
      </Card>
      <Card as="section">
        <h2 className="text-lg font-bold">Only look at the times</h2>
        <p className="mt-1">
          You can read the{' '}
          <Link to="/trains" className="text-brand underline">
            timetable of every train
          </Link>{' '}
          without an account.
        </p>
      </Card>
    </div>
  );
}

/** The first page a visitor sees: the train search, or the way to it. */
export default function HomePage() {
  const { status, user } = useAuth();

  return (
    <>
      <PageHeading>Train tickets, made simple</PageHeading>
      {/* The free server sleeps at times, and the first answer takes up to a minute. */}
      {status === 'loading' && (
        <div className="mt-2">
          <Loading />
        </div>
      )}
      {status === 'guest' && <LoginPrompt />}
      {/* The key makes React start again for another user, so lists never mix. */}
      {status === 'loggedIn' && <TrainSearch key={user.id} />}
    </>
  );
}
