import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { Cell, Section, Tile, Tiles } from '../../components/ui.jsx';
import { REASON_LABEL, formatDateTime, signed } from '../../format.js';

// Talabaning o'z profili: har bir guruhdagi ball, o'rin, streak, joker
export default function MyProgress() {
  const nav = useNav();
  const [rows, setRows] = useState(null);
  useEffect(() => { api('GET', '/api/me/profile').then(setRows).catch(() => setRows([])); }, []);
  if (!rows || !rows.length) return null;
  return rows.map(g => (
    <div key={g.groupId}>
      <Section header={`Mening natijam · ${g.title}`} />
      <Tiles>
        <Tile value={g.points} label={g.weekPoints ? `Ball · bu hafta ${signed(g.weekPoints)}` : 'Ball'} />
        <Tile value={g.rank ? `${g.rank}-o'rin` : '—'} label={`Guruhda ${g.total} talabadan`} tone={g.rank === 1 ? 'ok' : null}
          onClick={() => nav.push('group', { id: g.groupId, tab: 'rating' })} />
        <Tile value={`🔥 ${g.streak}`} label={`Uzluksizlik (${g.streakLen} tagacha)`} />
        <Tile value={`🃏 ${g.jokers}`} label={`Joker (${g.jokerCost} ball = 1 ta)`} />
      </Tiles>
      {g.history.length > 0 && (
        <Section header="Oxirgi ballar">
          {g.history.slice(0, 5).map((h, i) => (
            <Cell key={i} title={h.note || REASON_LABEL[h.reason] || h.reason} subtitle={`${REASON_LABEL[h.reason] || ''} · ${formatDateTime(h.created_at)}`}
              right={<b style={{ color: h.amount < 0 ? 'var(--danger)' : '#34c759' }}>{signed(h.amount)}</b>} />
          ))}
        </Section>
      )}
    </div>
  ));
}
