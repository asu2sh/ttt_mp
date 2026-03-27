/* Minimal Nakama TypeScript runtime typings for compilation.
   For full typings, vendor `index.d.ts` from heroiclabs/nakama-common. */

declare namespace nkruntime {
  interface Context {
    userId?: string;
    username?: string;
  }

  interface Logger {
    info(message: string): void;
    warn(message: string): void;
    error(message: string): void;
    debug(message: string): void;
  }

  interface Nakama {
    matchCreate(module: string, params?: Record<string, unknown>): string;
    matchList(
      limit: number,
      authoritative: boolean,
      label: string,
      minSize: number,
      maxSize: number,
      query: string
    ): any[];
  }

  interface MatchDispatcher {
    broadcastMessage(
      opCode: number,
      data: string,
      presences: Presence[] | null,
      sender: Presence | null,
      reliable: boolean
    ): void;
  }

  interface Presence {
    userId: string;
    sessionId: string;
    username?: string;
  }

  interface MatchMessage {
    opCode: number;
    data: string;
    sender: Presence;
  }

  type MatchInitFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    params: Record<string, unknown> | null
  ) => { state: any; tickRate: number; label: string };

  type MatchJoinAttemptFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: any,
    presence: Presence,
    metadata: Record<string, unknown> | null
  ) => { state: any; accept: boolean; rejectMessage?: string };

  type MatchJoinFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: any,
    presences: Presence[]
  ) => { state: any };

  type MatchLeaveFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: any,
    presences: Presence[]
  ) => { state: any };

  type MatchLoopFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: any,
    messages: MatchMessage[]
  ) => { state: any } | null;

  type MatchTerminateFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: any,
    graceSeconds: number
  ) => { state: any };

  type MatchSignalFunction = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    dispatcher: MatchDispatcher,
    tick: number,
    state: any,
    data: string
  ) => { state: any; data: string | null };

  type InitModule = (
    ctx: Context,
    logger: Logger,
    nk: Nakama,
    initializer: Initializer
  ) => void;

  interface Initializer {
    registerMatch(module: string, handlers: Record<string, unknown>): void;
    registerRpc(id: string, fn: Function): void;
  }
}

