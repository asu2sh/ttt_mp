/* global nk, logger, Nakama */

type JsonObject = Record<string, unknown>;

const OPCODE_STATE = 1;
const OPCODE_MOVE = 2;
const OPCODE_ERROR = 3;
const OPCODE_MATCH_READY = 4;

type Mark = "X" | "O";
type Cell = Mark | "";

interface MoveMessage {
  idx: number; // 0..8
}

interface MatchState {
  board: Cell[];
  players: { [userId: string]: Mark };
  userIds: string[]; // turn order slot 0 then 1
  turn: Mark;
  winner: Mark | "Draw" | null;
  lastMoveAtMs: number;
  isPrivate: boolean;
}

function emptyState(isPrivate: boolean): MatchState {
  return {
    board: Array.from({ length: 9 }, () => ""),
    players: {},
    userIds: [],
    turn: "X",
    winner: null,
    lastMoveAtMs: Date.now(),
    isPrivate,
  };
}

function computeWinner(board: Cell[]): Mark | "Draw" | null {
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ] as const;

  for (const [a, b, c] of lines) {
    const v = board[a];
    if (v !== "" && v === board[b] && v === board[c]) return v;
  }
  if (board.every((c) => c !== "")) return "Draw";
  return null;
}

function broadcastState(ctx: nkruntime.Context, dispatcher: nkruntime.MatchDispatcher, state: MatchState) {
  dispatcher.broadcastMessage(OPCODE_STATE, JSON.stringify(state), null, null, true);
}

function sendError(dispatcher: nkruntime.MatchDispatcher, presence: nkruntime.Presence, message: string) {
  dispatcher.broadcastMessage(
    OPCODE_ERROR,
    JSON.stringify({ message }),
    [presence],
    null,
    true
  );
}

const matchInit: nkruntime.MatchInitFunction = (ctx, logger, nk, params) => {
  const isPrivate = !!(params && (params as JsonObject).private);
  const state = emptyState(isPrivate);
  return { state, tickRate: 10, label: JSON.stringify({ game: "ttt", private: isPrivate }) };
};

const matchJoinAttempt: nkruntime.MatchJoinAttemptFunction = (ctx, logger, nk, dispatcher, tick, state, presence, metadata) => {
  const s = state as MatchState;
  if (s.winner) return { state: s, accept: false, rejectMessage: "Match finished" };
  if (s.userIds.includes(presence.userId)) return { state: s, accept: true };
  if (s.userIds.length >= 2) return { state: s, accept: false, rejectMessage: "Match is full" };
  return { state: s, accept: true };
};

const matchJoin: nkruntime.MatchJoinFunction = (ctx, logger, nk, dispatcher, tick, state, presences) => {
  const s = state as MatchState;

  for (const p of presences) {
    if (s.userIds.includes(p.userId)) continue;
    s.userIds.push(p.userId);
  }

  // Assign marks deterministically by join order.
  if (s.userIds.length > 0) s.players[s.userIds[0]] = "X";
  if (s.userIds.length > 1) s.players[s.userIds[1]] = "O";

  // When both players present, announce ready + broadcast initial state.
  if (s.userIds.length === 2) {
    dispatcher.broadcastMessage(OPCODE_MATCH_READY, JSON.stringify({ ready: true }), null, null, true);
  }
  broadcastState(ctx, dispatcher, s);

  return { state: s };
};

const matchLeave: nkruntime.MatchLeaveFunction = (ctx, logger, nk, dispatcher, tick, state, presences) => {
  const s = state as MatchState;
  for (const p of presences) {
    // Mark remaining player as winner by forfeit.
    const mark = s.players[p.userId];
    if (mark) {
      const otherId = s.userIds.find((id) => id !== p.userId);
      if (otherId && !s.winner && s.userIds.length === 2) {
        s.winner = s.players[otherId] ?? null;
      }
    }
    delete s.players[p.userId];
    s.userIds = s.userIds.filter((id) => id !== p.userId);
  }
  broadcastState(ctx, dispatcher, s);
  return { state: s };
};

const matchLoop: nkruntime.MatchLoopFunction = (ctx, logger, nk, dispatcher, tick, state, messages) => {
  const s = state as MatchState;

  for (const m of messages) {
    if (m.opCode !== OPCODE_MOVE) continue;

    if (s.winner) {
      sendError(dispatcher, m.sender, "Game is already finished.");
      continue;
    }

    if (s.userIds.length !== 2) {
      sendError(dispatcher, m.sender, "Waiting for opponent.");
      continue;
    }

    const senderMark = s.players[m.sender.userId];
    if (!senderMark) {
      sendError(dispatcher, m.sender, "You are not a player in this match.");
      continue;
    }

    if (senderMark !== s.turn) {
      sendError(dispatcher, m.sender, "Not your turn.");
      continue;
    }

    let decoded: MoveMessage | null = null;
    try {
      decoded = JSON.parse(m.data) as MoveMessage;
    } catch {
      sendError(dispatcher, m.sender, "Invalid move payload.");
      continue;
    }

    const idx = decoded?.idx;
    if (typeof idx !== "number" || idx < 0 || idx > 8 || (idx | 0) !== idx) {
      sendError(dispatcher, m.sender, "Move idx must be an integer 0..8.");
      continue;
    }

    if (s.board[idx] !== "") {
      sendError(dispatcher, m.sender, "Cell already occupied.");
      continue;
    }

    s.board[idx] = senderMark;
    s.lastMoveAtMs = Date.now();

    const winner = computeWinner(s.board);
    s.winner = winner;
    if (!winner) s.turn = s.turn === "X" ? "O" : "X";

    broadcastState(ctx, dispatcher, s);
  }

  // End match if no players remain.
  if (s.userIds.length === 0) return null;

  return { state: s };
};

const matchTerminate: nkruntime.MatchTerminateFunction = (ctx, logger, nk, dispatcher, tick, state, graceSeconds) => {
  return { state };
};

const matchSignal: nkruntime.MatchSignalFunction = (ctx, logger, nk, dispatcher, tick, state, data) => {
  return { state, data: null };
};

function rpcCreatePrivateMatch(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string) {
  const matchId = nk.matchCreate("ttt", { private: true });
  return JSON.stringify({ matchId });
}

function rpcJoinMatch(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string) {
  const body = payload ? (JSON.parse(payload) as { matchId?: string }) : {};
  if (!body.matchId) throw Error("matchId is required");
  return JSON.stringify({ matchId: body.matchId });
}

function rpcListMatches(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string) {
  const limit = 50;
  const minSize = 0;
  const maxSize = 2;
  const label = "";
  const authoritative = true;
  const query = "+label.game:ttt +label.private:false";
  const matches = nk.matchList(limit, authoritative, label, minSize, maxSize, query);
  return JSON.stringify({ matches });
}

function rpcMatchmake(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string) {
  // Client should use realtime matchmaker; this RPC is a lightweight helper.
  return JSON.stringify({ ok: true, hint: "Use socket.addMatchmaker(...)" });
}

function rpcCreatePublicMatch(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string) {
  const matchId = nk.matchCreate("ttt", { private: false });
  return JSON.stringify({ matchId });
}

// Note: automatic matchmaking pairing is handled via Nakama's matchmaker + a matchmaker matched hook,
// which is configured in `InitModule` below.
function matchmakerMatched(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, matchedUsers: unknown) {
  // In full typings, `matchedUsers` is `nkruntime.MatchmakerMatched`.
  // We'll treat it as a generic object with `users: { presence: { userId: string } }[]` shape.
  const mu = matchedUsers as { users?: Array<{ presence?: { userId?: string } }> };
  const matchId = nk.matchCreate("ttt", { private: false });
  return { matchId, userIds: (mu.users ?? []).map((u) => u.presence?.userId).filter(Boolean) };
}

const InitModule: nkruntime.InitModule = (ctx, logger, nk, initializer) => {
  initializer.registerMatch("ttt", {
    matchInit,
    matchJoinAttempt,
    matchJoin,
    matchLeave,
    matchLoop,
    matchTerminate,
    matchSignal,
  });

  initializer.registerRpc("ttt_create_private_match", rpcCreatePrivateMatch);
  initializer.registerRpc("ttt_join_match", rpcJoinMatch);
  initializer.registerRpc("ttt_list_matches", rpcListMatches);
  initializer.registerRpc("ttt_matchmake", rpcMatchmake);
  initializer.registerRpc("ttt_create_public_match", rpcCreatePublicMatch);
  // Some Nakama versions expose this as a function registration rather than initializer method.
  // If your Nakama build supports `initializer.registerMatchmakerMatched`, wire it here.
  // (We keep this runtime-compatible by only calling when present.)
  const anyInit = initializer as unknown as { registerMatchmakerMatched?: Function };
  if (typeof anyInit.registerMatchmakerMatched === "function") {
    anyInit.registerMatchmakerMatched(matchmakerMatched);
  }

  logger.info("Tic-Tac-Toe runtime loaded.");
};

// Nakama's JS runtime expects `InitModule` on the global scope.
// This keeps compatibility across module systems.
(globalThis as unknown as { InitModule?: unknown }).InitModule = InitModule;

export { InitModule };

