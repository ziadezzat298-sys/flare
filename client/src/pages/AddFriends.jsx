import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Avatar, EmptyState, Spinner, useDebounced } from '../components/ui.jsx';

export default function AddFriends({ me, onRequestSent, onOpenProfile }) {
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 260);
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!debounced) {
      setResults([]);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    setError('');
    api(`/users/search?q=${encodeURIComponent(debounced)}`)
      .then((d) => {
        if (!cancelled) setResults(d.users || []);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  async function sendRequest(user) {
    setBusyId(user.id);
    setError('');
    setNotice('');
    try {
      const res = await api('/friends/requests', { method: 'POST', body: { username: user.username } });
      const state = res.status === 'accepted' ? 'friends' : 'outgoing';
      setNotice(
        res.status === 'accepted'
          ? `You and @${user.username} are now friends 🎉`
          : `Friend request sent to @${user.username}.`,
      );
      setResults((prev) => prev.map((u) => (u.id === user.id ? { ...u, relationship: { state } } : u)));
      onRequestSent?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  function copyUsername() {
    const text = `@${me.username} on Flare — add me and let's keep a streak alive 🔥`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        },
        () => {},
      );
    }
  }

  const showEmptySearch = debounced && !searching && results.length === 0 && !error;

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>Add Friends</h1>
          <p className="page-sub">Search people by username</p>
        </div>
      </div>

      <div className="share-card">
        <div>
          <span className="share-label">Your username</span>
          <strong className="share-username">@{me.username}</strong>
        </div>
        <button type="button" className="btn btn-soft btn-sm" onClick={copyUsername}>
          {copied ? 'Copied ✓' : 'Copy invite'}
        </button>
      </div>

      <div className="search-box">
        <span className="search-icon" aria-hidden="true">
          🔍
        </span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by username…"
          autoCapitalize="none"
          spellCheck={false}
          aria-label="Search users by username"
        />
      </div>

      {error ? <div className="form-error">{error}</div> : null}
      {notice ? <div className="form-notice">{notice}</div> : null}
      {searching ? <Spinner label="Searching…" /> : null}

      {showEmptySearch ? (
        <EmptyState
          icon="🕵️"
          title="No one found"
          text={`Nobody matches “${debounced}”. Usernames are unique — double-check the spelling.`}
        />
      ) : null}

      {!debounced && !searching ? (
        <EmptyState
          icon="🧍"
          title="Find your people"
          text="Type a username above. Send a request and once they accept you can chat and start a streak."
        />
      ) : null}

      <ul className="list">
        {results.map((u) => {
          const rel = u.relationship?.state || 'none';
          return (
            <li key={u.id} className="list-row static">
              <button type="button" className="row-identity" onClick={() => onOpenProfile(u.username)}>
                <Avatar user={u} size={46} />
                <div className="row-main">
                  <span className="row-name">{u.displayName || u.username}</span>
                  <span className="row-preview">@{u.username}</span>
                </div>
              </button>
              <div className="row-actions">
                {rel === 'none' ? (
                  <button type="button" className="btn btn-primary btn-sm" disabled={busyId === u.id} onClick={() => sendRequest(u)}>
                    {busyId === u.id ? '…' : 'Add friend'}
                  </button>
                ) : null}
                {rel === 'incoming' ? (
                  <button type="button" className="btn btn-primary btn-sm" disabled={busyId === u.id} onClick={() => sendRequest(u)}>
                    Accept request
                  </button>
                ) : null}
                {rel === 'outgoing' ? <span className="pill pill-pending">Requested</span> : null}
                {rel === 'friends' ? <span className="pill pill-friends">Friends ✓</span> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
