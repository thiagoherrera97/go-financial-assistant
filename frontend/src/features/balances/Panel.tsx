import './styles.css'
import { BalanceHero } from './components/BalanceHero'
import { BalanceTable } from './components/BalanceTable'
import { CyclePaceCard } from './components/CyclePaceCard'
import { HideValuesToggle } from './components/HideValuesToggle'
import { InstitutionCard } from './components/InstitutionCard'
import { QuickRail } from './components/QuickRail'
import { UpcomingCard } from './components/UpcomingCard'
import { useHideValues } from './lib/useHideValues'
import { SalaryCard } from './components/SalaryCard'
import { DebtsCard } from './components/DebtsCard'
import { useBalances, useCurrentCycle, useSalary } from './api'
import { currentMonth } from '../../shared/lib/months'

export default function Panel() {
  const query = useBalances()
  const salary = useSalary()
  const cycle = useCurrentCycle(currentMonth())
  const { hidden, toggle } = useHideValues()
  const data = query.data
  // "hoje" e "ontem" são relativos ao momento em que os dados chegaram.
  const now = new Date(query.dataUpdatedAt)

  return (
    <>
      <div className="bal-top">
        <h1 className="page-title">Painel</h1>
        <HideValuesToggle hidden={hidden} onToggle={toggle} />
      </div>

      {data ? (
        data.institutions.length === 0 ? (
          <p className="state">
            Nenhuma conta sincronizada. Configure o Open Finance (veja a seção Open Finance do README) e use “Sincronizar”.
          </p>
        ) : (
          <div className={`chart-body ${query.isFetching ? 'is-stale' : ''}`}>
            <BalanceHero data={data} hidden={hidden} now={now} />
            <QuickRail />
            {cycle.data && <CyclePaceCard cycle={cycle.data} hidden={hidden} now={now} />}
            <UpcomingCard institutions={data.institutions} cycle={cycle.data} hidden={hidden} now={now} />
            {salary.data && <SalaryCard salary={salary.data} hidden={hidden} />}
            <DebtsCard
              hidden={hidden}
              accounts={data.institutions.flatMap((i) =>
                i.accounts.map((a) => ({ id: a.id, label: `${i.name} · ${a.name}${a.last4 ? ` final ${a.last4}` : ''}` })),
              )}
            />
            <div className="bal-grid">
              {data.institutions.map((i) => (
                <InstitutionCard key={i.id} institution={i} hidden={hidden} now={now} />
              ))}
            </div>
            <BalanceTable data={data} hidden={hidden} />
          </div>
        )
      ) : query.isError ? (
        <div className="state error" role="alert">
          Não foi possível carregar os saldos.{' '}
          <button type="button" className="btn" onClick={() => query.refetch()}>
            Tentar de novo
          </button>
        </div>
      ) : (
        <Skeleton />
      )}
    </>
  )
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando saldos">
      <div className="bal-skel bal-skel-hero" />
      <div className="bal-grid">
        <div className="bal-skel bal-skel-card" />
        <div className="bal-skel bal-skel-card" />
      </div>
    </div>
  )
}
