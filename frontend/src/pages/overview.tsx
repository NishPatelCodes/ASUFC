import { money, Funding, Api } from '../api';
import { Data, Panel, BalanceMetrics, shortDate } from '../ui';
import { FundingTable } from './funding';
import { ExpiryTimeline, ProgramPace, RunwayChart, useOverviewCharts } from '../charts';
import { attentionItems, NeedsAttention, WeekCard } from '../home';
import type { Go } from '../shell';

export function Overview({
  data,
  year,
  openPage,
  api,
}: {
  data: Data;
  year: string;
  openPage: Go;
  api: Api;
}) {
  // Refetch the chart numbers whenever the ledger data reloads after a save.
  const { charts, error: chartError, loading: chartLoading } = useOverviewCharts(api, year, data);
  const cash = data.dashboard.funding.find((source) => source.kind === 'cash');
  const credit = data.dashboard.funding.find((source) => source.kind === 'credit');
  const funding = data.funding.filter((source) => source.academic_year === year);
  const unallocated = (kind: Funding['kind']) =>
    funding
      .filter((source) => source.kind === kind)
      .reduce((total, source) => total + Number(source.unallocated_cents), 0);
  const recent = data.transactions
    .filter(
      (purchase) =>
        purchase.status === 'confirmed' && purchase.allocations.some((row) => row.academic_year === year),
    )
    .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date) || b.id - a.id)
    .slice(0, 5);

  const items = attentionItems(data, year, charts, openPage);
  const chartStatus = chartError ? (
    <p role="alert" className="error">
      Charts could not load: {chartError}
    </p>
  ) : null;
  const refreshing = chartLoading && charts ? ' refreshing' : '';
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => openPage('Transactions')}>Record a purchase</button>
        <button className="secondary" onClick={() => openPage('Reports')}>
          Open spending reports
        </button>
      </div>
      <div className="home-kpis">
        <section className="panel balance-panel" aria-labelledby="cash-overview">
          <h2 id="cash-overview">Cash</h2>
          <BalanceMetrics
            values={[
              ['Cash remaining', (cash?.capacity ?? 0) - (cash?.spent ?? 0)],
              ['Cash received', cash?.received ?? 0],
              ['Cash spent', cash?.spent ?? 0],
            ]}
          />
        </section>
        <section className="panel balance-panel" aria-labelledby="credit-overview">
          <h2 id="credit-overview">Purchasing credits</h2>
          <BalanceMetrics
            values={[
              ['Credit remaining', (credit?.capacity ?? 0) - (credit?.spent ?? 0)],
              ['Credit received', credit?.received ?? 0],
              ['Credit used', credit?.spent ?? 0],
            ]}
          />
        </section>
        <WeekCard week={charts?.week ?? null} />
      </div>
      <div className="home-split">
        <NeedsAttention items={items} loading={!charts && !chartError} />
        <section className="panel m-0" aria-labelledby="recent-overview">
          <h2 id="recent-overview">Recent purchases</h2>
          {recent.length ? (
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Supplier</th>
                    <th scope="col" className="num">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((purchase) => (
                    <tr key={purchase.id}>
                      <td className="whitespace-nowrap">{shortDate(purchase.purchase_date)}</td>
                      <td className="cell-strong">{purchase.supplier}</td>
                      <td className="num">
                        {money(purchase.cents)}
                        <small>CAD</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No confirmed purchases for this year.</p>
          )}
          <button className="secondary overview-link" onClick={() => openPage('History')}>
            View transaction history
          </button>
        </section>
      </div>
      {chartStatus}
      <div className={'viz-area-group' + refreshing}>
        {!charts ? (
          !chartError && (
            <p className="viz-empty" role="status">
              Loading charts…
            </p>
          )
        ) : (
          <>
            <ProgramPace rows={charts.pace} />
            <div className="viz-grid-2">
              {charts.runway.map((r) => (
                <RunwayChart
                  key={r.kind}
                  r={r}
                  start={charts.starts_on}
                  end={charts.ends_on}
                  today={charts.today}
                />
              ))}
            </div>
            <ExpiryTimeline
              rows={charts.expiry}
              start={charts.starts_on}
              end={charts.ends_on}
              today={charts.today}
            />
          </>
        )}
      </div>
      <section className="panel m-0" aria-labelledby="funding-overview">
        <h2 id="funding-overview">Expected and unallocated funding</h2>
        <BalanceMetrics
          values={[
            ['Expected cash', cash?.expected ?? 0],
            ['Expected credit', credit?.expected ?? 0],
            ['Unallocated cash', unallocated('cash')],
            ['Unallocated credit', unallocated('credit')],
            ...((cash?.unconfirmed ?? 0) + (credit?.unconfirmed ?? 0) > 0
              ? ([['Unconfirmed pledges', (cash?.unconfirmed ?? 0) + (credit?.unconfirmed ?? 0)]] as [
                  string,
                  number,
                ][])
              : []),
            ...((cash?.returned ?? 0) + (credit?.returned ?? 0) > 0
              ? ([['Returned to funders', (cash?.returned ?? 0) + (credit?.returned ?? 0)]] as [
                  string,
                  number,
                ][])
              : []),
          ]}
        />
        <p className="muted">
          Expected funds become available after receipt is confirmed. Check restrictions and expiry before
          allocating a balance.
        </p>
        <details>
          <summary>Carry-forward totals</summary>
          <dl className="carry-totals">
            <dt>Cash carried in</dt>
            <dd>{money(cash?.carried_in ?? 0)}</dd>
            <dt>Cash carried out</dt>
            <dd>{money(cash?.carried_out ?? 0)}</dd>
            <dt>Credit carried in</dt>
            <dd>{money(credit?.carried_in ?? 0)}</dd>
            <dt>Credit carried out</dt>
            <dd>{money(credit?.carried_out ?? 0)}</dd>
          </dl>
        </details>
      </section>
      <Panel title="Funding balances">
        <FundingTable rows={funding} />
      </Panel>
    </div>
  );
}
