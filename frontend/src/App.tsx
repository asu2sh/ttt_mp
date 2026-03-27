import { useEffect, useMemo, useRef, useState } from "react";
import type { MatchmakerMatched, Match } from "@heroiclabs/nakama-js";
import { connectSocket, createClient, loginDevice, onMatched, randomDeviceId } from "./lib/nakama";
import "./App.css";

const OPCODE_STATE = 1;
const OPCODE_MOVE = 2;
const OPCODE_ERROR = 3;
const OPCODE_MATCH_READY = 4;

type Mark = "X" | "O";
type Cell = Mark | "";

type MatchState = {
  board: Cell[];
  players: Record<string, Mark>;
  userIds: string[];
  turn: Mark;
  winner: Mark | "Draw" | null;
  lastMoveAtMs: number;
  isPrivate: boolean;
};

function App() {
  const client = useMemo(() => createClient(), []);

  const [username, setUsername] = useState(() => localStorage.getItem("ttt_username") ?? "");
  const [status, setStatus] = useState<string>("Not connected");
  const [error, setError] = useState<string>("");

  const [socketReady, setSocketReady] = useState(false);
  const [matchId, setMatchId] = useState<string>("");
  const sessionRef = useRef<any>(null);
  const socketRef = useRef<any>(null);
  const matchRef = useRef<Match | null>(null);

  const [state, setState] = useState<MatchState | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setError("");
        setStatus("Authenticating…");
        const deviceId = randomDeviceId();
        const session = await loginDevice(client, deviceId, username || undefined);
        if (cancelled) return;
        sessionRef.current = session;

        setStatus("Connecting realtime…");
        const socket = await connectSocket(client, session);
        if (cancelled) return;
        socketRef.current = socket;

        socket.onmatchdata = (md) => {
          const text = new TextDecoder().decode(md.data);
          if (md.op_code === OPCODE_STATE) {
            setState(JSON.parse(text) as MatchState);
          } else if (md.op_code === OPCODE_ERROR) {
            const e = JSON.parse(text) as { message?: string };
            setError(e.message ?? "Server error");
          } else if (md.op_code === OPCODE_MATCH_READY) {
            // no-op; UI derives readiness from state userIds length
          }
        };

        onMatched(socket, async (matched: MatchmakerMatched) => {
          try {
            setError("");
            setStatus("Matched! Joining…");
            const m = await socket.joinMatch(matched.match_id);
            matchRef.current = m;
            setMatchId(m.match_id);
            setStatus("In match");
          } catch (e) {
            setError(String(e));
          }
        });

        setSocketReady(true);
        setStatus("Connected");
      } catch (e) {
        setError(String(e));
        setStatus("Disconnected");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, username]);

  const myUserId = sessionRef.current?.user_id ?? "";

  const myMark = state?.players?.[myUserId] ?? null;

  async function startMatchmaking() {
    setError("");
    const socket = socketRef.current;
    if (!socket) return;
    setStatus("Searching…");
    await socket.addMatchmaker("+label.game:ttt +label.private:false", 2, 2, { mode: "classic" });
  }

  async function createPrivateRoom() {
    setError("");
    const session = sessionRef.current;
    if (!session) return;
    const res = await client.rpc(session, "ttt_create_private_match", {});
    const body =
      typeof res.payload === "string"
        ? (JSON.parse(res.payload) as { matchId: string })
        : ((res.payload ?? {}) as { matchId: string });
    setMatchId(body.matchId);
    setStatus("Private room created. Joining…");
    const socket = socketRef.current;
    if (socket) {
      const m = await socket.joinMatch(body.matchId);
      matchRef.current = m;
      setStatus("In match");
    }
  }

  async function joinById() {
    setError("");
    const socket = socketRef.current;
    if (!socket || !matchId) return;
    const m = await socket.joinMatch(matchId);
    matchRef.current = m;
    setStatus("In match");
  }

  async function play(idx: number) {
    setError("");
    const socket = socketRef.current;
    const m = matchRef.current;
    if (!socket || !m) return;
    await socket.sendMatchState(m.match_id, OPCODE_MOVE, JSON.stringify({ idx }));
  }

  const canPlay = state && !state.winner && state.userIds.length === 2 && myMark === state.turn;

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">Tic‑Tac‑Toe</div>
        <div className="pill">{status}</div>
      </header>

      <main className="main">
        <section className="card">
          <div className="row">
            <label className="label">Username</label>
            <input
              className="input"
              value={username}
              placeholder="player123"
              onChange={(e) => {
                setUsername(e.target.value);
                localStorage.setItem("ttt_username", e.target.value);
              }}
            />
          </div>

          <div className="row actions">
            <button className="btn" disabled={!socketReady} onClick={startMatchmaking}>
              Find match
            </button>
            <button className="btn secondary" disabled={!socketReady} onClick={createPrivateRoom}>
              Create private room
            </button>
          </div>

          <div className="row">
            <label className="label">Match ID</label>
            <input className="input" value={matchId} onChange={(e) => setMatchId(e.target.value)} placeholder="paste match id" />
            <button className="btn" disabled={!socketReady || !matchId} onClick={joinById}>
              Join
            </button>
          </div>

          {error ? <div className="error">{error}</div> : null}
        </section>

        <section className="card">
          <div className="meta">
            <div>
              <div className="k">You</div>
              <div className="v">{myMark ? `${myMark}` : "Spectator / waiting"}</div>
            </div>
            <div>
              <div className="k">Turn</div>
              <div className="v">{state?.winner ? "—" : state?.turn ?? "—"}</div>
            </div>
            <div>
              <div className="k">Result</div>
              <div className="v">{state?.winner ?? "—"}</div>
            </div>
          </div>

          <div className="board" aria-label="Tic tac toe board">
            {(state?.board ?? Array.from({ length: 9 }, () => "")).map((cell, i) => (
              <button
                key={i}
                className="cell"
                onClick={() => play(i)}
                disabled={!canPlay || cell !== ""}
                aria-label={`cell-${i}`}
              >
                {cell}
              </button>
            ))}
          </div>
          <div className="hint">
            {state?.userIds?.length !== 2 ? "Waiting for another player to join…" : canPlay ? "Your move" : "Opponent's move"}
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
