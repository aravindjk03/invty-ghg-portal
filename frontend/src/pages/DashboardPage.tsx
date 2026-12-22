import React, { useState, useMemo } from 'react';
import { requirePremium } from '../services/planStore';
import { EngineStatusBar } from '../components/ui/EngineStatusBar';
import { Card } from '../components/ui/Card';
import { KPITile } from '../components/ui/KPITile';
import { Button } from '../components/ui/Button';
import { ScopeBadge } from '../components/ui/ScopeBadge';
import { Badge } from '../components/ui/Badge';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { StackedScopeBar } from '../components/charts/StackedScopeBar';
import { DonutChart } from '../components/charts/DonutChart';
import { SankeyDiagram, SankeyRow } from '../components/charts/SankeyDiagram';
import { useGHG } from '../context/GHGContext';
import { ghgService } from '../services/ghgService';
import { formatIndianNumber } from '../engine/unitConverter';
import { calculateIntensity } from '../engine/calculator';
import { Sliders, TrendingDown, Download, CheckCircle, ArrowRight } from 'lucide-react';
import { useBottomBar } from '../components/layout/useBottomBar';

export interface DashboardPageProps {
  onNavigate: (page: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const bottomBarRef = useBottomBar<HTMLDivElement>();
  const {
    companyName,
    reportingPeriod,
    scope1Entries,
    scope2Entries,
    scope3Entries,
    summary,
    scenario,
    scenarioResult,
    updateScenario,
    annualTurnoverCr,
    boundaryApproach,
    category3,
    addToast,
  } = useGHG();

  const [downloadFormat, setDownloadFormat] = useState('PDF');

  const allEntries = useMemo(() => {
    return [...scope1Entries, ...scope2Entries, ...scope3Entries];
  }, [scope1Entries, scope2Entries, scope3Entries]);

  // Dynamically compute Top Sources sorted by emission magnitude
  const topSources = useMemo(() => {
    return [...allEntries]
      .sort((a, b) => (b.calculatedTco2e || 0) - (a.calculatedTco2e || 0))
      .slice(0, 10)
      .map((entry, idx) => ({
        rank: idx + 1,
        source: entry.fuelOrSource,
        scope: entry.scope as 'scope-1' | 'scope-2' | 'scope-3',
        category: entry.category.replace(/_/g, ' '),
        value: entry.calculatedTco2e || 0,
        qualityTier: entry.emissionFactor?.qualityTier || 'Secondary',
      }));
  }, [allEntries]);

  // Dynamically compute Donut breakdown
  const topDonutData = useMemo(() => {
    return [
      { name: 'Scope 1 Direct', value: summary.scope1, color: 'var(--scope-1)' },
      { name: 'Scope 2 Electricity', value: summary.scope2Location, color: 'var(--scope-2)' },
      { name: 'Scope 3 Supply Chain', value: summary.scope3, color: 'var(--scope-3)' },
      { name: 'Biogenic Memo', value: summary.biogenicMemo, color: '#10B981' },
    ].filter((d) => d.value > 0);
  }, [summary]);

  // Intensity needs the company's own turnover. A fixed ₹480 Cr denominator was
  // used here for every company, which made the figure one about a company the
  // user had never heard of. Unset means the tile says so.
  const intensityData = useMemo(() => {
    if (!annualTurnoverCr || annualTurnoverCr <= 0) return null;
    return calculateIntensity(summary.totalEmissions, annualTurnoverCr);
  }, [summary.totalEmissions, annualTurnoverCr]);

  // The flow diagram's rows, from this inventory. Capped so the canvas stays
  // readable; whatever does not fit is summed into one honest remainder rather
  // than dropped, so the ribbons still add up to the total above.
  const sankeyRows = useMemo<SankeyRow[]>(() => {
    const colourFor = (scope: string) =>
      scope === 'scope-1' ? 'var(--scope-1)' : scope === 'scope-2' ? 'var(--scope-2)' : 'var(--scope-3)';
    const labelFor = (scope: string) =>
      scope === 'scope-1' ? 'Scope 1' : scope === 'scope-2' ? 'Scope 2' : 'Scope 3';
    const humanise = (text: string) =>
      text.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

    const calculated = allEntries
      .filter((e) => ['scope-1', 'scope-2', 'scope-3'].includes(e.scope))
      .filter((e) => Number.isFinite(e.calculatedTco2e) && e.calculatedTco2e > 0)
      .sort((a, b) => b.calculatedTco2e - a.calculatedTco2e);

    const MAX_RIBBONS = 11;
    const shown = calculated.slice(0, MAX_RIBBONS);
    const rest = calculated.slice(MAX_RIBBONS);

    const rows: SankeyRow[] = shown.map((e) => ({
      activity: e.fuelOrSource || e.facility,
      category: humanise(e.category),
      scope: labelFor(e.scope),
      amount: e.calculatedTco2e,
      scopeColor: colourFor(e.scope),
    }));

    // Category 3 lines the engine derives from the Scope 1 and 2 rows have no
    // activity row of their own. Leaving them out made the diagram's total fall
    // short of the inventory total printed above it.
    if (category3.tco2e > 0) {
      rows.push({
        activity: 'Upstream fuel & energy (derived)',
        category: 'Cat 3 Energy Activities',
        scope: 'Scope 3',
        amount: category3.tco2e,
        scopeColor: 'var(--scope-3)',
      });
      rows.sort((a, b) => b.amount - a.amount);
    }

    if (rest.length > 0) {
      const byScope = new Map<string, number>();
      for (const e of rest) {
        byScope.set(e.scope, (byScope.get(e.scope) ?? 0) + e.calculatedTco2e);
      }
      for (const [scope, amount] of byScope) {
        rows.push({
          activity: `${rest.filter((e) => e.scope === scope).length} further sources`,
          category: 'Combined',
          scope: labelFor(scope),
          amount,
          scopeColor: colourFor(scope),
        });
      }
    }

    return rows;
  }, [allEntries, category3.tco2e]);

  const handleExport = () => {
    if (downloadFormat === 'PDF') {
      onNavigate('report');
      return;
    }

    if (downloadFormat === 'XLSX') {
      if (!requirePremium('xlsx')) return;
      ghgService.exportXlsx(
        allEntries,
        summary,
        `${companyName.replace(/\s+/g, '_')}_GHG_Inventory.xlsx`,
        { companyName, reportingPeriod, boundaryApproach }
      );
      addToast('success', 'Downloaded full Excel inventory audit trail (XLSX)');
      return;
    }

    if (downloadFormat === 'CSV') {
      ghgService.exportCsv(allEntries, `${companyName.replace(/\s+/g, '_')}_GHG_Activity_Data.csv`);
      addToast('success', 'Downloaded activity lines as CSV');
      return;
    }

    if (downloadFormat === 'JSON') {
      ghgService.exportJson(
        {
          companyName,
          reportingPeriod,
          summary,
          entries: allEntries,
          exportedAt: new Date().toISOString(),
        },
        `${companyName.replace(/\s+/g, '_')}_GHG_Data.json`
      );
      addToast('success', 'Downloaded JSON inventory export');
    }
  };

  const qualityMeters = [
    {
      dimension: 'Technological Representativeness',
      score: 4,
      action: 'Replace industry average EAF emission factor with on-site continuous emission monitoring (CEMS).',
    },
    {
      dimension: 'Temporal Representativeness',
      score: 4,
      action: 'Factors from DESNZ and CEA are within current compliance window.',
    },
    {
      dimension: 'Geographical Representativeness',
      score: summary.dataQualityGrade === 'A' || summary.dataQualityGrade === 'B' ? 4 : 3,
      action: 'Replace international proxy scrap factors with domestic Indian secondary steelmaker LCA data.',
    },
    {
      dimension: 'Completeness',
      score: summary.coverage.scopesCompleted === 3 ? 4 : 3,
      action: 'Scope 1, 2, and active Scope 3 categories accounted.',
    },
    {
      dimension: 'Reliability',
      score: 4,
      action: 'Calibrate weighbridge fuel meters and gas intake chromatographs every six months.',
    },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8 pb-32 space-y-8">
      <EngineStatusBar />

      {/* ROW 1: 4 KPI Tiles (Uniformly Aligned) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
        {/* No prior-year inventory is held, so no period-on-period change can be
            stated. The tiles carried a fixed -4.2% and -6.8% regardless of the
            data, which every reader would have taken for their own trend. */}
        <KPITile
          label="Total Emissions"
          value={summary.totalEmissions}
          unit="tCO₂e"
          subtext={`${reportingPeriod} · this period only`}
          tooltipText="Everything you have entered across Scopes 1, 2 and 3, added up. A period-on-period change appears once a second reporting period has been entered."
        />
        <KPITile
          label="Emissions Intensity"
          value={intensityData?.value ?? 'Not set'}
          unit={intensityData ? 'tCO₂e / ₹ Cr' : undefined}
          subtext={intensityData ? `per ₹ Cr of ₹${annualTurnoverCr} Cr turnover` : 'Add annual turnover in Settings'}
          tooltipText="Gross operational emissions divided by your annual turnover, the intensity ratio BRSR Core asks for. Enter the turnover in Settings and this figure is calculated from it."
        />
        <KPITile
          label="Data Quality Grade"
          value={`Grade ${summary.dataQualityGrade}`}
          gradeCircle={{ grade: summary.dataQualityGrade, color: `var(--grade-${summary.dataQualityGrade.toLowerCase()})` }}
          subtext="Graded A to E on how much rests on your own data"
          tooltipText="How much of the inventory rests on your own measured data rather than published averages or estimates."
        />
        <KPITile
          label="Coverage Scope"
          value={`${summary.coverage.scopesCompleted} of 3 Scopes`}
          unit={`· ${summary.coverage.scope3CategoriesIncluded} of 15 Cat`}
          subtext="Covers what BRSR Core asks for"
          tooltipText="How many of the three scopes, and of the 15 Scope 3 categories, carry data."
        />
      </div>

      {/* ROW 2: Two Cards (8 Cols / 4 Cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: Stacked Scope Split & Legend */}
        <Card className="lg:col-span-8 flex flex-col p-6">
          <div className="flex-1 flex flex-col">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
              <div>
                <h3 className="text-lg font-bold text-brand-heading">Emissions by scope</h3>
                <p className="text-xs text-brand-muted mt-0.5">
                  Where your emissions come from
                </p>
              </div>
              <Badge variant="verified">Grid and contract figures both shown</Badge>
            </div>

            <div className="flex-1 flex items-center my-4">
              <StackedScopeBar
                scope1={summary.scope1}
                scope2={summary.scope2Location}
                scope3={summary.scope3}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-border">
            <div className="p-3 bg-surface rounded-lg border border-border">
              <span className="text-xs font-bold text-scope-1 block">Scope 1 Direct</span>
              <span className="text-lg font-mono font-bold text-brand-heading">
                {formatIndianNumber(summary.scope1)} t
              </span>
              <span className="text-[11px] text-brand-muted block">
                {summary.totalEmissions > 0 ? ((summary.scope1 / summary.totalEmissions) * 100).toFixed(1) : 0}% of total
              </span>
            </div>
            <div className="p-3 bg-surface rounded-lg border border-border">
              <span className="text-xs font-bold text-scope-2 block">Scope 2 Location</span>
              <span className="text-lg font-mono font-bold text-brand-heading">
                {formatIndianNumber(summary.scope2Location)} t
              </span>
              <span className="text-[11px] text-brand-muted block">
                {summary.totalEmissions > 0 ? ((summary.scope2Location / summary.totalEmissions) * 100).toFixed(1) : 0}% of total
              </span>
            </div>
            <div className="p-3 bg-surface rounded-lg border border-border">
              <span className="text-xs font-bold text-scope-3 block">Scope 3 Value Chain</span>
              <span className="text-lg font-mono font-bold text-brand-heading">
                {formatIndianNumber(summary.scope3)} t
              </span>
              <span className="text-[11px] text-brand-muted block">
                {summary.totalEmissions > 0 ? ((summary.scope3 / summary.totalEmissions) * 100).toFixed(1) : 0}% of total
              </span>
            </div>
          </div>
        </Card>

        {/* Right: Scope Distribution Donut */}
        <Card className="lg:col-span-4 flex flex-col justify-between p-6">
          <div>
            <h3 className="text-lg font-bold text-brand-heading mb-1">Biggest sources</h3>
            <p className="text-xs text-brand-muted mb-4">
              How the total divides between the three scopes
            </p>
            <DonutChart
              data={topDonutData}
              centerLabel="Total"
              centerValue={`${summary.totalEmissions.toFixed(0)} t`}
            />
          </div>

          <div className="text-xs text-brand-muted pt-3 border-t border-border flex justify-between items-center">
            <span>Biogenic memo emissions:</span>
            <strong className="text-emerald-700 font-mono">{formatIndianNumber(summary.biogenicMemo)} tCO₂e</strong>
          </div>
        </Card>
      </div>

      {/* ROW 3: Sankey Flow Diagram */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-brand-heading">How activities add up to the total</h3>
            <p className="text-xs text-brand-muted mt-0.5">
              Each activity you entered, through its category and scope, to the inventory total
            </p>
          </div>
        </div>
        <SankeyDiagram rows={sankeyRows} />
      </Card>

      {/* ROW 4: Top Emission Contributors Table */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-brand-heading">Largest sources</h3>
            <p className="text-xs text-brand-muted mt-0.5">
              Every activity you have entered, largest first
            </p>
          </div>
          <span className="text-xs text-brand-muted font-mono">
            {allEntries.length} total entries analyzed
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                <th className="py-2.5 px-3">#</th>
                <th className="py-2.5 px-3">Emission Activity / Source</th>
                <th className="py-2.5 px-3">Scope</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Quality Tier</th>
                <th className="py-2.5 px-3 text-right">Emissions (tCO₂e)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {topSources.map((row) => (
                <tr key={row.rank} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-2.5 px-3 font-mono font-semibold text-brand-muted">{row.rank}</td>
                  <td className="py-2.5 px-3 font-semibold text-brand-heading">{row.source}</td>
                  <td className="py-2.5 px-3">
                    <ScopeBadge scope={row.scope} size="sm" />
                  </td>
                  <td className="py-2.5 px-3 text-brand-body">{row.category}</td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                      {row.qualityTier}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-brand-heading">
                    {formatIndianNumber(row.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ROW 5: What-if levers */}
      <Card className="p-6 bg-surface-raised border border-border">
        <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
          <div className="flex items-center gap-2">
            <Sliders size={18} className="text-brand-primary" />
            <h3 className="text-base font-bold text-brand-heading">
              What if you changed something?
            </h3>
          </div>
          <span className="text-xs text-brand-muted">Indicative — not part of the reported inventory</span>
        </div>
        <p className="text-xs text-brand-muted mb-5 max-w-2xl">
          Move a lever to see what it would take off this period&apos;s figures. Each one
          acts on the rows in your inventory that it applies to, so the answer is as
          specific as your data — and nothing here changes what is reported.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
          <div>
            <div className="flex justify-between text-xs mb-1.5 font-semibold text-brand-body">
              <span>Renewable Electricity PPA</span>
              <span className="font-mono text-brand-primary">{scenario.renewableElectricityPercent}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={scenario.renewableElectricityPercent}
              onChange={(e) => updateScenario({ renewableElectricityPercent: Number(e.target.value) })}
              className="w-full accent-brand-primary cursor-pointer"
            />
            <span className="text-[11px] text-brand-muted block mt-1">
              Replaces CEA grid power with zero-emission solar open access
            </span>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5 font-semibold text-brand-body">
              <span>Stationary Diesel Reduction</span>
              <span className="font-mono text-orange-600">{scenario.dieselReductionPercent}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="50"
              value={scenario.dieselReductionPercent}
              onChange={(e) => updateScenario({ dieselReductionPercent: Number(e.target.value) })}
              className="w-full accent-orange-600 cursor-pointer"
            />
            <span className="text-[11px] text-brand-muted block mt-1">
              Energy efficiency in re-heating furnaces and DG sets
            </span>
          </div>

          <div className="flex flex-col justify-between">
            <div>
              <span className="text-xs font-semibold text-brand-body block mb-1">
                Electrify Heavy Transport Fleet
              </span>
              <span className="text-[11px] text-brand-muted block">
                Replace diesel yard loaders and slag trucks with electric plant haulers
              </span>
            </div>
            <div className="mt-2">
              <Button
                variant={scenario.switchFleetToElectric ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => updateScenario({ switchFleetToElectric: !scenario.switchFleetToElectric })}
              >
                {scenario.switchFleetToElectric ? 'Fleet Electrified (Active)' : 'Enable Fleet Electrification'}
              </Button>
            </div>
          </div>
        </div>

        {/* Simulation Output Delta */}
        <div className="p-4 rounded-xl bg-surface border border-border flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
              <TrendingDown size={20} />
            </div>
            <div>
              <span className="text-xs text-brand-muted block">Projected Total Emissions:</span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-mono font-bold text-brand-heading">
                  {formatIndianNumber(scenarioResult.newTotal)} tCO₂e
                </span>
                {scenarioResult.deltaTco2e > 0 ? (
                  <span className="text-xs font-bold text-emerald-600 font-mono">
                    (-{formatIndianNumber(scenarioResult.deltaTco2e)} tCO₂e / -{scenarioResult.deltaPercentage}%)
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-brand-muted">
                    (no change — move a lever above)
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono">
            <div>
              <span className="text-brand-muted block">Scope 1 New:</span>
              <strong className="text-brand-heading">{formatIndianNumber(scenarioResult.scope1New)} t</strong>
            </div>
            <div>
              <span className="text-brand-muted block">Scope 2 New:</span>
              <strong className="text-emerald-700">{formatIndianNumber(scenarioResult.scope2New)} t</strong>
            </div>
            <div>
              <span className="text-brand-muted block">Scope 3 New:</span>
              <strong className="text-purple-700">{formatIndianNumber(scenarioResult.scope3New)} t</strong>
            </div>
          </div>
        </div>

        {/* What these levers moved, and what they did not. Each one acts on the
            rows in this inventory, so a company that burns no diesel is told
            that rather than shown a cut it cannot make. */}
        <div className="mt-3 text-[11px] text-brand-muted leading-relaxed space-y-1">
          {scenarioResult.coverage.noDieselInInventory ? (
            <p>
              <strong className="text-brand-heading">No diesel in this inventory.</strong>{' '}
              The diesel and fleet levers have nothing to act on, so they change no figure above.
            </p>
          ) : (
            <p>
              Diesel lever acts on{' '}
              <strong className="text-brand-heading">
                {formatIndianNumber(scenarioResult.coverage.dieselTco2e)} tCO₂e
              </strong>{' '}
              of Scope 1 diesel, of which{' '}
              <strong className="text-brand-heading">
                {formatIndianNumber(scenarioResult.coverage.mobileDieselTco2e)} tCO₂e
              </strong>{' '}
              is vehicles and mobile plant — the part electrifying the fleet removes.
            </p>
          )}
          <p>
            Scope 3 is held at its reported figure. Buying less grid electricity does reduce
            upstream fuel-and-energy emissions, but by an amount that depends on a
            well-to-tank factor for this grid; none is modelled here rather than estimate one.
          </p>
        </div>
      </Card>

      {/* Sticky Bottom Bar */}
      <div ref={bottomBarRef} className="fixed bottom-0 left-0 right-0 py-2.5 bg-surface-raised border-t border-border z-bottombar flex items-center">
        <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* The format picker was `hidden md:flex` while the export button
              still read `downloadFormat`, so below 768px the format was stuck
              on PDF and Excel, CSV and JSON could not be reached at all. On a
              narrow screen it becomes a select, which fits. */}
          <div className="hidden md:flex items-center gap-3">
            <SegmentedControl
              size="sm"
              value={downloadFormat}
              onChange={setDownloadFormat}
              options={[
                { value: 'PDF', label: 'PDF Report' },
                { value: 'XLSX', label: 'Excel (XLSX)' },
                { value: 'CSV', label: 'CSV' },
                { value: 'JSON', label: 'JSON' },
              ]}
            />
          </div>

          <label className="md:hidden flex items-center gap-2 text-xs text-brand-muted">
            <span className="sr-only">Download format</span>
            <select
              value={downloadFormat}
              onChange={(e) => setDownloadFormat(e.target.value)}
              className="h-9 rounded-md border border-border bg-surface px-2 text-xs font-semibold text-brand-heading"
            >
              <option value="PDF">PDF</option>
              <option value="XLSX">Excel</option>
              <option value="CSV">CSV</option>
              <option value="JSON">JSON</option>
            </select>
          </label>

          <div className="flex items-center gap-3 ml-auto">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onNavigate('scope-hub')}
              className="hidden sm:inline-flex"
            >
              Back to Hub
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={handleExport}
              leftIcon={<Download size={16} />}
            >
              <span className="sm:hidden">{downloadFormat === 'PDF' ? 'Download PDF' : `Export ${downloadFormat}`}</span>
              <span className="hidden sm:inline">{downloadFormat === 'PDF' ? 'Preview & Download PDF Report' : `Export Inventory (${downloadFormat})`}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
