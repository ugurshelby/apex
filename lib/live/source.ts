/**
 * Live timing data source abstraction (Faz 25).
 *
 * Two concrete implementations:
 *  - `openf1`: authenticated (or locked) OpenF1 REST polling (`createOpenF1LiveSource`)
 *  - `replay`: local fixture replay driven by a simulated clock (`lib/live/replay.ts`)
 */

export type LiveGroup =
  | 'session'
  | 'drivers'
  | 'fast'
  | 'control'
  | 'laps'
  | 'tyres'
  | 'weather';

export interface RawLiveSession {
  session_key: number;
  meeting_key?: number;
  session_name: string;
  session_type: string;
  date_start: string;
  date_end: string;
  year: number;
  circuit_key?: number;
  circuit_short_name: string;
  country_name?: string;
  location?: string;
}

export interface RawLiveDriver {
  driver_number: number;
  name_acronym: string;
  full_name: string;
  team_name: string;
  team_colour: string | null;
}

export interface RawLivePosition {
  driver_number: number;
  position: number;
  date: string;
}

export interface RawLiveInterval {
  driver_number: number;
  gap_to_leader: number | string | null;
  interval: number | string | null;
  date: string;
}

export interface RawLiveRaceControl {
  date: string;
  lap_number: number | null;
  category: string;
  flag: string | null;
  message: string;
  scope: string | null;
}

export interface RawLiveLap {
  driver_number: number;
  lap_number: number;
  lap_duration: number | null;
  date_start: string | null;
  is_pit_out_lap: boolean | null;
}

export interface RawLiveStint {
  driver_number: number;
  stint_number: number;
  lap_start: number;
  lap_end: number | null;
  compound: string | null;
  tyre_age_at_start: number | null;
}

export interface RawLivePit {
  driver_number: number;
  lap_number: number;
  date: string;
  pit_duration: number | null;
}

export interface RawLiveWeather {
  date: string;
  air_temperature: number;
  track_temperature: number;
  rainfall: number;
}

export interface LiveGroupPayloadMap {
  session: RawLiveSession | null;
  drivers: RawLiveDriver[];
  fast: {
    position: RawLivePosition[];
    intervals: RawLiveInterval[];
  };
  control: RawLiveRaceControl[];
  laps: RawLiveLap[];
  tyres: {
    stints: RawLiveStint[];
    pit: RawLivePit[];
  };
  weather: RawLiveWeather[];
}

export interface FetchGroupOptions {
  sessionKey?: number;
  /** Intervals exist only for Race and Sprint sessions; skip them otherwise to save 12 req/min. */
  includeIntervals?: boolean;
  /** ISO cursor for incremental `race_control` (`date>`) and `laps` (`date_start>`). */
  since?: string;
  /** Simulated timestamp in ms (used by replay source and deterministic tests). */
  nowMs?: number;
}

export interface FetchGroupResult<G extends LiveGroup> {
  data: LiveGroupPayloadMap[G];
  upstreamCalls: number;
}

export interface LiveSource {
  readonly kind: 'openf1' | 'replay';
  fetchGroup<G extends LiveGroup>(
    group: G,
    opts?: FetchGroupOptions,
  ): Promise<FetchGroupResult<G>>;
}

export interface OpenF1LiveTransport {
  fetchLatestSession: () => Promise<RawLiveSession | null>;
  fetchDrivers: (sessionKey: number) => Promise<RawLiveDriver[]>;
  fetchPositions: (sessionKey: number, since?: string) => Promise<RawLivePosition[]>;
  fetchIntervals: (sessionKey: number, since?: string) => Promise<RawLiveInterval[]>;
  fetchRaceControl: (sessionKey: number, since?: string) => Promise<RawLiveRaceControl[]>;
  fetchLaps: (sessionKey: number, since?: string) => Promise<RawLiveLap[]>;
  fetchStints: (sessionKey: number) => Promise<RawLiveStint[]>;
  fetchPit: (sessionKey: number) => Promise<RawLivePit[]>;
  fetchWeather: (sessionKey: number) => Promise<RawLiveWeather[]>;
}

type GroupHandlers = {
  [K in LiveGroup]: (opts: FetchGroupOptions) => Promise<FetchGroupResult<K>>;
};

export function createLiveSourceFromHandlers(
  kind: 'openf1' | 'replay',
  handlers: GroupHandlers,
): LiveSource {
  const byGroup = new Map<LiveGroup, (opts: FetchGroupOptions) => Promise<FetchGroupResult<LiveGroup>>>([
    ['session', handlers.session],
    ['drivers', handlers.drivers],
    ['fast', handlers.fast],
    ['control', handlers.control],
    ['laps', handlers.laps],
    ['tyres', handlers.tyres],
    ['weather', handlers.weather],
  ]);

  return {
    kind,
    fetchGroup<G extends LiveGroup>(
      group: G,
      opts: FetchGroupOptions = {},
    ): Promise<FetchGroupResult<G>> {
      const fn = byGroup.get(group) as
        | ((o: FetchGroupOptions) => Promise<FetchGroupResult<G>>)
        | undefined;
      if (!fn) {
        return Promise.reject(new Error(`Unknown live group: ${group}`));
      }
      return fn(opts);
    },
  };
}

/**
 * Production OpenF1 live source backed by an injected HTTP transport
 * (wired to `lib/f1/sources/openf1.ts` in L3).
 */
export function createOpenF1LiveSource(transport: OpenF1LiveTransport): LiveSource {
  return createLiveSourceFromHandlers('openf1', {
    async session() {
      const session = await transport.fetchLatestSession();
      return { data: session, upstreamCalls: 1 };
    },
    async drivers(opts) {
      if (opts.sessionKey === undefined) return { data: [], upstreamCalls: 0 };
      const rows = await transport.fetchDrivers(opts.sessionKey);
      return { data: rows, upstreamCalls: 1 };
    },
    async fast(opts) {
      if (opts.sessionKey === undefined) {
        return { data: { position: [], intervals: [] }, upstreamCalls: 0 };
      }
      if (opts.includeIntervals === false) {
        const position = await transport.fetchPositions(opts.sessionKey, opts.since);
        return { data: { position, intervals: [] }, upstreamCalls: 1 };
      }
      const [position, intervals] = await Promise.all([
        transport.fetchPositions(opts.sessionKey, opts.since),
        transport.fetchIntervals(opts.sessionKey, opts.since),
      ]);
      return { data: { position, intervals }, upstreamCalls: 2 };
    },
    async control(opts) {
      if (opts.sessionKey === undefined) return { data: [], upstreamCalls: 0 };
      const rows = await transport.fetchRaceControl(opts.sessionKey, opts.since);
      return { data: rows, upstreamCalls: 1 };
    },
    async laps(opts) {
      if (opts.sessionKey === undefined) return { data: [], upstreamCalls: 0 };
      const rows = await transport.fetchLaps(opts.sessionKey, opts.since);
      return { data: rows, upstreamCalls: 1 };
    },
    async tyres(opts) {
      if (opts.sessionKey === undefined) {
        return { data: { stints: [], pit: [] }, upstreamCalls: 0 };
      }
      const [stints, pit] = await Promise.all([
        transport.fetchStints(opts.sessionKey),
        transport.fetchPit(opts.sessionKey),
      ]);
      return { data: { stints, pit }, upstreamCalls: 2 };
    },
    async weather(opts) {
      if (opts.sessionKey === undefined) return { data: [], upstreamCalls: 0 };
      const rows = await transport.fetchWeather(opts.sessionKey);
      return { data: rows, upstreamCalls: 1 };
    },
  });
}
