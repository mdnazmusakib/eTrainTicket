import Card from '../../components/Card';
import PageHeading from '../../components/PageHeading';
import JourneyDetails from './JourneyDetails';

/**
 * The heading of a page about one journey: the train, and the details.
 *
 * @param {object} props
 * @param {string} props.step - what the user does on this page, for the browser tab
 * @param {{ number: number, nameEn: string }} props.train
 * @param {Parameters<typeof JourneyDetails>[0]} props.details - all other props
 */
export default function JourneyCard({ step, train, ...details }) {
  return (
    <Card as="section">
      <PageHeading
        title={`${step}, ${train.nameEn} (${train.number})`}
        className="text-xl font-bold"
      >
        {train.nameEn} ({train.number})
      </PageHeading>
      <JourneyDetails {...details} />
    </Card>
  );
}
