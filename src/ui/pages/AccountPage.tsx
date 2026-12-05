import { useMemo, useState } from 'react';
import type { Page } from '../../App';
import type { AnalyzerStatus } from '../../analysis/backgroundAnalyzer';
import { useAccountData } from '../../analytics/useAccountData';
import { useSettings } from '../../storage/SettingsContext';
import { primaryName } from '../../storage/settings';
import { AccuracyChart } from '../account/AccuracyChart';
import { DEFAULT_FILTER, FilterBar, toFilter, type FilterState } from '../account/FilterBar';
import { plural } from '../account/format';
import { MistakesPanel } from '../account/MistakesPanel';
import { OpeningsTable } from '../account/OpeningsTable';
import { ProfileCard, useProfile } from '../account/ProfileCard';
import { RatingChart, chessComHistory } from '../account/RatingChart';
import { ResultsPanel } from '../account/ResultsPanel';
import { Button } from '../kit/Button';
import { EmptyState } from '../kit/EmptyState';
import { Skeleton } from '../kit/Skeleton';

interface Props {
  navigate: (p: Page) => void;
  /** The background analyzer's progress: shown where nothing is analysed yet, and new analyses reload the page's data. */
  analysis?: AnalyzerStatus;
}

const PAGE = 'mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-8 md:py-10';

export default function AccountPage({ navigate, analysis }: Props) {
  const [settings] = useSettings();
  const lichessName = primaryName(settings, 'lichess');
  const chessComName = primaryName(settings, 'chesscom');
  const lichess = useProfile('lichess', lichessName);
  const chessCom = useProfile('chess.com', chessComName);

  const [filterState, setFilterState] = useState<FilterState>(DEFAULT_FILTER);
  const filter = useMemo(() => toFilter(filterState), [filterState]);
  const { facts, summary, all, timeControls, openingsLoaded, loading, error, retry } = useAccountData(filter, analysis?.done);
  const ccHistory = useMemo(() => chessComHistory(all, id => timeControls.get(id)), [all, timeControls]);

  const header = <h1 className="m-0 text-2xl font-semibold tracking-tight text-fg">Account</h1>;

  if (!lichessName && !chessComName) {
    return (
      <div className={PAGE}>
        {header}
        <EmptyState
          title="Add your usernames"
          body={<p>Your Lichess and Chess.com usernames tell the app which side you played, so your ratings, results and mistakes can show up here.</p>}
          action={{ label: 'Open Settings', onClick: () => navigate({ name: 'settings' }) }}
        />
      </div>
    );
  }

  const undatedOutOfRange = filterState.range !== 'all'
    ? all.filter(f => f.date === null).length : 0;

  return (
    <div className={PAGE}>
      {header}

      <div className="grid gap-4 md:grid-cols-2">
        {lichessName && <ProfileCard site="lichess" username={lichessName} state={lichess} />}
        {chessComName && <ProfileCard site="chess.com" username={chessComName} state={chessCom} />}
      </div>

      <RatingChart
        lichess={lichessName ? { username: lichessName, history: lichess.data?.history } : undefined}
        chessCom={chessComName ? { username: chessComName, points: ccHistory } : undefined}
      />

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/45 bg-danger/12 px-4 py-3 text-sm text-danger-fg">
          <span>Couldn't read your games{all.length > 0 ? ': showing what was read before' : ''}.</span>
          <Button size="sm" onClick={retry}>Retry</Button>
        </div>
      )}

      {error && all.length === 0 ? null : loading ? (
        <div className="flex flex-col gap-4" aria-label="Loading analytics">
          <Skeleton className="h-10" /><Skeleton className="h-48" /><Skeleton className="h-48" />
        </div>
      ) : all.length === 0 ? (
        <EmptyState
          title="No games imported"
          body={<p>Import your games from Lichess or Chess.com and your results, accuracy, openings and mistakes appear here.</p>}
          action={{ label: 'Import games', onClick: () => navigate({ name: 'library' }) }}
        />
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <FilterBar value={filterState} onChange={setFilterState} />
            <p className="m-0 text-xs text-muted">
              Showing {summary.total} of {plural(all.length, 'game')}
              {!filterState.includeComputer && ' (games vs the computer left out)'}
              {undatedOutOfRange > 0 && `; ${plural(undatedOutOfRange, 'undated game')} can't be placed in a date range`}.
            </p>
          </div>
          {summary.total === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
              <p className="m-0">No games match these filters.</p>
              <Button size="sm" onClick={() => setFilterState(DEFAULT_FILTER)}>Reset filters</Button>
            </div>
          ) : (
            <>
              <ResultsPanel summary={summary} facts={facts} />
              <AccuracyChart summary={summary} facts={facts} navigate={navigate} status={analysis}
                analysisEnabled={settings.backgroundAnalysis} />
              <OpeningsTable openings={summary.openings} facts={facts} openingsLoaded={openingsLoaded} navigate={navigate}
                includeComputer={filterState.includeComputer} />
              <MistakesPanel mistakes={summary.mistakes} analysed={summary.analysed} navigate={navigate} status={analysis}
                analysisEnabled={settings.backgroundAnalysis} />
            </>
          )}
        </>
      )}
    </div>
  );
}
