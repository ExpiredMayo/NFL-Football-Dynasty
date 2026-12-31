/* ============================================================
   draft-reveal.js — the big pick-announcement pop-up
   ============================================================
   Shown after a team selects a player in either draft: the
   player's portrait, his new team's logo and name, and the pick.
   ============================================================ */

import { esc } from '../core/util.js';
import { heightStr } from '../core/player.js';
import { teamLogo, playerAvatar, posBadge, nflShield } from './widgets.js';
import { store } from './store.js';

const playerName = (p) => `${p?.firstName ?? ''} ${p?.lastName ?? ''}`.trim() || 'Player';

export function draftPickReveal(league, popup) {
  if (!league || !popup) return '';
  const team = league.teams?.[popup.teamId] ?? null;
  const player = popup.player
    ?? (team?.roster ?? []).find((p) => p.id === popup.playerId)
    ?? null;
  if (!team || !player) return '';

  const name = playerName(player);
  const teamName = team.fullName ?? `${team.city ?? ''} ${team.name ?? team.abbr ?? ''}`.trim();
  const isUser = popup.isUser ?? (team.id === league.playerTeamId);
  const colors = team.colors ?? {};
  const roundPick = popup.round
    ? `ROUND ${popup.round}${popup.pick ? ` · PICK ${popup.pick}` : ''}`
    : '';
  const overall = popup.overallPick ? `${popup.overallPick} OVERALL` : '';
  const mode = popup.mode === 'fantasy' ? 'FANTASY DRAFT' : 'NFL DRAFT';
  const meta = [
    player.pos,
    player.college || null,
    player.height ? heightStr(player.height) : null,
    player.weight ? `${player.weight} lbs` : null,
  ].filter(Boolean).join(' · ');
  const place = [team.city, team.conf, team.div].filter(Boolean).join(' · ');

  return `<div class="dpr-backdrop" data-dpr-backdrop>
    <div class="dpr-card" role="dialog" aria-modal="true"
      aria-label="${esc(name)} selected by ${esc(teamName)}"
      style="--dpr-primary:${esc(colors.primary ?? '#1d4ed8')};--dpr-secondary:${esc(colors.secondary ?? '#93c5fd')}">
      <div class="dpr-head">
        ${nflShield('dpr-league')}
        <div class="dpr-head-copy">
          <b>${esc(mode)} · ${esc(String(league.seasonYear ?? ''))}</b>
          <span>${esc([roundPick, overall].filter(Boolean).join(' · ') || 'Selection')}</span>
        </div>
        <span class="dpr-tag">${isUser ? 'Your pick' : 'Pick is in'}</span>
      </div>

      <div class="dpr-main">
        <div class="dpr-portrait">
          ${playerAvatar(player, team, 'dpr')}
          <div class="dpr-portrait-tags">
            ${posBadge(player.pos)}
            ${player.jersey ? `<span class="dpr-jersey">#${esc(String(player.jersey))}</span>` : ''}
          </div>
        </div>

        <div class="dpr-info">
          <div class="dpr-kicker">New team</div>
          <div class="dpr-team">
            ${teamLogo(team, 'xl')}
            <div class="dpr-team-copy">
              <b>${esc(teamName)}</b>
              ${place ? `<span>${esc(place)}</span>` : ''}
            </div>
          </div>

          <div class="dpr-player">
            <div class="dpr-name">${esc(name)}</div>
            <div class="dpr-meta">${esc(meta || '—')}</div>
            <div class="dpr-chips">
              <span class="chip info">${esc(String(player.overall ?? '—'))} OVR</span>
              ${player.age ? `<span class="chip">Age ${esc(String(player.age))}</span>` : ''}
            </div>
          </div>
        </div>
      </div>

      <div class="dpr-foot">
        <span class="dpr-note">Tap anywhere to dismiss</span>
      </div>
    </div>
  </div>`;
}

export function bindDraftReveal(root) {
  const backdrop = root.querySelector('[data-dpr-backdrop]');
  if (!backdrop) return;
  backdrop.addEventListener('click', () => store.dismissDraftPopup());
}
