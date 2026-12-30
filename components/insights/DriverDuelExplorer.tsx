'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  formatConstructorName,
  formatInteger,
  formatPercent,
  normalizeSearch,
  resolveDuelState,
  unpackDuelDriver,
} from './helpers';
import type { DuelDriver, DuelLabels, TrimmedDuelData } from './types';

interface DriverDuelExplorerProps {
  data: TrimmedDuelData;
  locale: string;
  labels: DuelLabels;
  initialPair?: [string, string];
}

function interpolate(
  template: string,
  values: Record<string, string | number>,
): string {
  let out = template;
  for (const [key, val] of Object.entries(values)) {
    out = out.replaceAll(`{${key}}`, String(val));
  }
  return out;
}

interface DriverComboboxProps {
  id: string;
  label: string;
  placeholder: string;
  noMatchText: string;
  drivers: readonly DuelDriver[];
  selectedId: string;
  onSelect: (driverId: string) => void;
}

function DriverCombobox({
  id,
  label,
  placeholder,
  noMatchText,
  drivers,
  selectedId,
  onSelect,
}: DriverComboboxProps) {
  const listId = `${id}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedDriver = useMemo(
    () => drivers.find((d) => d.id === selectedId) ?? null,
    [drivers, selectedId],
  );

  const [query, setQuery] = useState<string>(
    selectedDriver ? selectedDriver.name : selectedId,
  );
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isEditing, setIsEditing] = useState(false);

  const displayValue = isEditing
    ? query
    : selectedDriver
      ? selectedDriver.name
      : selectedId;

  const matches = useMemo(() => {
    const needle = normalizeSearch(isEditing ? query : '');
    if (!needle) return drivers.slice(0, 40);
    const results: DuelDriver[] = [];
    for (const driver of drivers) {
      if (
        normalizeSearch(driver.name).includes(needle) ||
        driver.id.includes(needle)
      ) {
        results.push(driver);
        if (results.length >= 40) break;
      }
    }
    return results;
  }, [drivers, isEditing, query]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setIsEditing(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const clampedIndex =
    matches.length > 0 ? Math.min(activeIndex, matches.length - 1) : -1;
  const activeOption = clampedIndex >= 0 ? matches.at(clampedIndex) : undefined;

  const commitSelection = (driver: DuelDriver) => {
    onSelect(driver.id);
    setQuery(driver.name);
    setIsEditing(false);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      <label
        htmlFor={id}
        className="label-caps mb-1.5 block text-text-low"
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={
          open && activeOption ? `${id}-opt-${activeOption.id}` : undefined
        }
        value={displayValue}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        onFocus={(e) => {
          setIsEditing(true);
          setQuery(selectedDriver ? selectedDriver.name : selectedId);
          setOpen(true);
          setActiveIndex(0);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setIsEditing(true);
          setQuery(e.target.value);
          setOpen(true);
          setActiveIndex(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) {
              setOpen(true);
              setActiveIndex(0);
            } else if (matches.length > 0) {
              setActiveIndex((prev) => (prev + 1) % matches.length);
            }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) {
              setOpen(true);
              setActiveIndex(Math.max(0, matches.length - 1));
            } else if (matches.length > 0) {
              setActiveIndex(
                (prev) => (prev - 1 + matches.length) % matches.length,
              );
            }
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (open && activeOption) {
              commitSelection(activeOption);
            } else if (isEditing && query.trim()) {
              const trimmed = query.trim();
              const exact = drivers.find(
                (d) =>
                  d.id === trimmed ||
                  normalizeSearch(d.name) === normalizeSearch(trimmed),
              );
              if (exact) {
                commitSelection(exact);
              } else {
                onSelect(trimmed);
                setIsEditing(false);
                setOpen(false);
              }
            }
          } else if (e.key === 'Escape') {
            setOpen(false);
            setIsEditing(false);
          }
        }}
        className="min-h-[44px] w-full border border-hairline bg-surface px-3.5 py-2.5 text-sm text-text-hi placeholder:text-text-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-hi"
      />

      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="pit-wall-scroll absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto border border-hairline bg-bg"
        >
          {matches.length === 0 ? (
            <li className="px-3.5 py-3 font-mono text-xs text-text-low">
              {noMatchText}
            </li>
          ) : (
            matches.map((driver, idx) => {
              const isHighlighted = idx === clampedIndex;
              const isCurrent = driver.id === selectedId;
              return (
                <li
                  key={driver.id}
                  id={`${id}-opt-${driver.id}`}
                  role="option"
                  aria-selected={isCurrent}
                  onMouseEnter={() => {
                    setActiveIndex(idx);
                  }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitSelection(driver);
                  }}
                  className={`flex min-h-[40px] cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-sm ${
                    isHighlighted
                      ? 'bg-surface-raised text-text-hi'
                      : 'text-text-mid hover:bg-surface'
                  }`}
                >
                  <span className="truncate font-medium text-text-hi">
                    {driver.name}
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-text-low">
                    {driver.from}–{driver.to}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}

function subscribeToPopstate(onStoreChange: () => void): () => void {
  window.addEventListener('popstate', onStoreChange);
  return () => {
    window.removeEventListener('popstate', onStoreChange);
  };
}

function getClientSearch(): string {
  return window.location.search;
}

function getServerSearch(): string {
  return '';
}

function syncPairToUrl(idA: string, idB: string) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.set('a', idA);
  url.searchParams.set('b', idB);
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(null, '', next);
}

export function DriverDuelExplorer({
  data,
  locale,
  labels,
  initialPair,
}: DriverDuelExplorerProps) {
  const baseId = useId();
  // Read ?a=&b= on the client via external store so the page stays statically generated.
  const clientSearch = useSyncExternalStore(
    subscribeToPopstate,
    getClientSearch,
    getServerSearch,
  );
  const [selectedPair, setSelectedPair] = useState<[string, string] | null>(
    null,
  );

  const urlPair = useMemo<[string, string]>(() => {
    if (initialPair) return initialPair;
    if (!clientSearch) return data.defaultPair;
    const params = new URLSearchParams(clientSearch);
    const paramA = params.get('a')?.trim();
    const paramB = params.get('b')?.trim();
    return [paramA || data.defaultPair[0], paramB || data.defaultPair[1]];
  }, [clientSearch, data.defaultPair, initialPair]);

  const [idA, idB] = selectedPair ?? urlPair;

  const drivers = useMemo(
    () =>
      data.drivers.map((tuple, index) => unpackDuelDriver(tuple, index)),
    [data.drivers],
  );

  const duel = useMemo(
    () => resolveDuelState(data.drivers, data.teammates, data.noiseVar, idA, idB),
    [data.drivers, data.teammates, data.noiseVar, idA, idB],
  );

  const updateA = (nextA: string) => {
    setSelectedPair([nextA, idB]);
    syncPairToUrl(nextA, idB);
  };

  const updateB = (nextB: string) => {
    setSelectedPair([idA, nextB]);
    syncPairToUrl(idA, nextB);
  };

  const handleSwap = () => {
    setSelectedPair([idB, idA]);
    syncPairToUrl(idB, idA);
  };

  const probA =
    duel.kind === 'pair' || duel.kind === 'no-path' || duel.kind === 'same'
      ? duel.probabilityA
      : 0.5;
  const probB = 1 - probA;

  return (
    <section
      aria-labelledby="insights-duel-heading"
      className="border-t border-hairline py-12"
    >
      <div className="max-w-2xl">
        <p className="label-caps text-text-low">{labels.eyebrow}</p>
        <h2
          id="insights-duel-heading"
          className="headline-lg mt-2 uppercase text-text-hi"
        >
          {labels.title}
        </h2>
        <p className="body-md mt-2 text-text-mid">{labels.subtitle}</p>
      </div>

      {/* Controls: Driver A | Swap | Driver B */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <DriverCombobox
          id={`${baseId}-driver-a`}
          label={labels.driverALabel}
          placeholder={labels.searchPlaceholder}
          noMatchText={labels.noMatch}
          drivers={drivers}
          selectedId={idA}
          onSelect={updateA}
        />

        <button
          type="button"
          onClick={handleSwap}
          aria-label={labels.swapLabel}
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center border border-hairline bg-surface px-3 font-mono text-sm text-text-mid transition-colors hover:border-text-mid hover:text-text-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-hi"
        >
          <span aria-hidden="true">⇄</span>
        </button>

        <DriverCombobox
          id={`${baseId}-driver-b`}
          label={labels.driverBLabel}
          placeholder={labels.searchPlaceholder}
          noMatchText={labels.noMatch}
          drivers={drivers}
          selectedId={idB}
          onSelect={updateB}
        />
      </div>

      {/* Result surface */}
      <div
        aria-live="polite"
        data-duel-state={duel.kind}
        className="mt-6 border-y border-hairline py-6"
      >
        {duel.kind === 'unknown' ? (
          <div role="status" className="space-y-1.5">
            <p className="body-md font-medium text-text-hi">
              {labels.unknownDriverTitle}
            </p>
            <p className="body-sm text-text-mid">
              {interpolate(labels.unknownDriverBody, {
                ids: duel.unknownIds.join(', '),
                count: formatInteger(drivers.length, locale),
              })}
            </p>
          </div>
        ) : duel.kind === 'same' ? (
          <div role="status" className="space-y-2">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-3xl font-bold tabular-nums text-text-hi">
                {formatPercent(0.5, locale)}
              </span>
              <span className="body-md font-medium text-text-hi">
                {labels.sameDriverTitle}
              </span>
            </div>
            <p className="body-sm text-text-mid">
              {interpolate(labels.sameDriverBody, { name: duel.driver.name })}
            </p>
          </div>
        ) : (
          <div>
            {/* Probability comparison */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="body-sm text-text-mid">{duel.a.name}</p>
                <p className="font-mono text-4xl font-bold leading-none tabular-nums text-text-hi sm:text-5xl">
                  {formatPercent(probA, locale)}
                </p>
                <p className="mt-1.5 font-mono text-xs tabular-nums text-text-low">
                  {interpolate(labels.driverMeta, {
                    from: duel.a.from,
                    to: duel.a.to,
                    starts: formatInteger(duel.a.starts, locale),
                    wins: formatInteger(duel.a.wins, locale),
                  })}
                </p>
              </div>

              <div className="min-w-0 text-right">
                <p className="body-sm text-text-mid">{duel.b.name}</p>
                <p className="font-mono text-4xl font-bold leading-none tabular-nums text-text-mid sm:text-5xl">
                  {formatPercent(probB, locale)}
                </p>
                <p className="mt-1.5 font-mono text-xs tabular-nums text-text-low">
                  {interpolate(labels.driverMeta, {
                    from: duel.b.from,
                    to: duel.b.to,
                    starts: formatInteger(duel.b.starts, locale),
                    wins: formatInteger(duel.b.wins, locale),
                  })}
                </p>
              </div>
            </div>

            {/* Split probability bar with 50% center hairline */}
            <div
              className="relative mt-5 flex h-3 w-full overflow-hidden border border-hairline bg-surface-raised"
              aria-hidden="true"
            >
              <div
                className="h-full bg-text-hi"
                style={{ width: `${(probA * 100).toFixed(2)}%` }}
              />
              <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-bg" />
            </div>

            <p className="body-md mt-4 text-text">
              {interpolate(labels.resultHeadline, {
                driverA: duel.a.name,
                driverB: duel.b.name,
                pctA: formatPercent(probA, locale),
              })}
            </p>
            <p className="body-sm mt-1 text-text-low">
              {labels.equalCarsNote}
            </p>

            {/* Teammate chain */}
            <div className="mt-7 border-t border-hairline pt-6">
              {duel.kind === 'no-path' ? (
                <div role="status" className="space-y-1">
                  <p className="label-caps text-text-mid">
                    {labels.noPathTitle}
                  </p>
                  <p className="body-sm text-text-low">
                    {interpolate(labels.noPathBody, {
                      driverA: duel.a.name,
                      driverB: duel.b.name,
                    })}
                  </p>
                </div>
              ) : (
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="label-caps text-text-mid">
                      {labels.chainHeading}
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-text-low">
                      {duel.chain.links.length === 1
                        ? labels.chainSingleStep
                        : interpolate(labels.chainSteps, {
                            steps: duel.chain.links.length,
                          })}
                    </span>
                  </div>

                  <ol
                    data-teammate-chain="true"
                    className="mt-4 flex flex-wrap items-center gap-y-3"
                  >
                    {duel.chain.path.map((driverIdx, stepIdx) => {
                      const person = drivers.at(driverIdx);
                      const nextLink = duel.chain.links.at(stepIdx);
                      const isEndpoint =
                        stepIdx === 0 || stepIdx === duel.chain.path.length - 1;
                      if (!person) return null;

                      return (
                        <li
                          key={`${person.id}-${String(stepIdx)}`}
                          className="inline-flex max-w-full flex-wrap items-center"
                        >
                          <span
                            className={`px-2 py-1 text-sm ${
                              isEndpoint
                                ? 'border border-text-hi/40 bg-surface-raised font-semibold text-text-hi'
                                : 'border border-hairline bg-surface text-text'
                            }`}
                          >
                            {person.name}
                          </span>

                          {nextLink ? (
                            <span
                              title={interpolate(labels.chainRacesTitle, {
                                races: formatInteger(nextLink.races, locale),
                              })}
                              className="mx-1.5 inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-text-mid"
                            >
                              <span
                                aria-hidden="true"
                                className="inline-block h-px w-3 bg-hairline"
                              />
                              <span>
                                {nextLink.year} ·{' '}
                                {formatConstructorName(nextLink.constructorId)}
                              </span>
                              <span
                                aria-hidden="true"
                                className="inline-block h-px w-3 bg-hairline"
                              />
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <p className="mt-3 font-mono text-[11px] text-text-low">
        {labels.urlHint}
      </p>
    </section>
  );
}
