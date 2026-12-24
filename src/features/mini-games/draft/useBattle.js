import { useEffect, useRef, useState } from 'react';
import { auth } from '../../../lib/firebase.js';

const endpoint = import.meta.env.VITE_BATTLE_URL || (import.meta.env.DEV
  ? 'ws://localhost:8790' : 'wss://crickauction-battles.crickauction.workers.dev');

let handoff;
const snapshot = state => ({...state, endsAt: Date.now() + state.deadline - state.now});

export function useBattle(game, code, uid, create, lobby) {
  const [room, setRoom] = useState(null);
  const [status, setStatus] = useState('Connecting…');
  const [error, setError] = useState('');
  const [ended, setEnded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const socket = useRef(null);
  const creating = useRef(create);

  useEffect(() => {
    let closed = false;
    let paused = false;
    let terminated = false;
    let generation = 0;
    let latest;
    let timer;
    let retries = 0;
    setEnded(false);
    function retry() {
      if (closed || paused || terminated) return;
      if (retries >= 5) return setStatus('Could not connect. Try again.');
      setStatus('Reconnecting…');
      timer = setTimeout(connect, Math.min(500 * 2 ** retries++, 5000));
    }
    async function connect() {
      if (closed || paused || terminated) return;
      const existing = socket.current;
      if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) return;
      const gen = ++generation;
      try {
        await Promise.resolve();
        if (closed || paused || terminated || gen !== generation || auth.currentUser?.uid !== uid) return;
        let ws;
        if (!lobby && handoff?.game === game && handoff.code === code &&
            handoff.uid === uid && handoff.ws.readyState === WebSocket.OPEN) {
          clearTimeout(handoff.timer);
          ws = handoff.ws;
          latest = handoff.room;
          handoff = null;
          setRoom(latest);
          setStatus('');
          creating.current = false;
        } else {
          const token = await auth.currentUser.getIdToken(creating.current);
          if (closed || paused || terminated || gen !== generation || !token || auth.currentUser?.uid !== uid) return;
          const url = new URL('/' + game + '/' + code, endpoint);
          if (creating.current) url.searchParams.set('create', '1');
          ws = new WebSocket(url, ['battle', token]);
        }
        socket.current = ws;
        ws.onmessage = event => {
          if (closed || paused || socket.current !== ws) return;
          const state = JSON.parse(event.data);
          if (state.error) return setError(state.error);
          retries = 0;
          creating.current = false;
          setStatus('');
          setError('');
          latest = snapshot(state);
          setRoom(latest);
        };
        ws.onclose = event => {
          if (closed || paused || socket.current !== ws) return;
          socket.current = null;
          if (event.code === 4001) {
            terminated = true;
            setEnded(true);
            setStatus(event.reason || 'Challenge closed.');
          } else retry();
        };
      } catch {
        if (gen === generation) retry();
      }
    }
    const hide = () => {
      paused = true;
      generation++;
      clearTimeout(timer);
      const ws = socket.current;
      socket.current = null;
      ws?.close();
    };
    const resume = () => {
      if (closed || terminated) return;
      paused = false;
      const ws = socket.current;
      if (!ws || (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING)) {
        clearTimeout(timer);
        retries = 0;
        connect();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') resume();
    };
    const doc = typeof document !== 'undefined' ? document : undefined;
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', resume);
    window.addEventListener('online', resume);
    doc?.addEventListener('visibilitychange', onVisibility);
    setStatus('Connecting…');
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('online', resume);
      doc?.removeEventListener('visibilitychange', onVisibility);
      const ws = socket.current;
      // Keep the authenticated socket only while the matching game route loads.
      if (lobby && latest && latest.phase !== 'waiting' && ws?.readyState === WebSocket.OPEN &&
          location.pathname === '/mini-games/' + game && new URLSearchParams(location.search).get('battle') === code) {
        const item = {game, code, uid, ws, room:latest};
        handoff = item;
        ws.onmessage = event => {
          const state = JSON.parse(event.data);
          if (!state.error) item.room = snapshot(state);
        };
        item.timer = setTimeout(() => {
          if (handoff === item) handoff = null;
          ws.close();
        }, 3000);
      } else ws?.close();
      socket.current = null;
    };
  }, [game, code, uid, attempt, lobby]);

  function send(type, choice) {
    if (socket.current?.readyState !== WebSocket.OPEN || !room) return;
    socket.current.send(JSON.stringify({type, choice, round:room.round, match:room.match}));
  }
  return {room, status, error, ended, send, retry:() => setAttempt(n => n+1)};
}
