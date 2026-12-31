/* ============================================================
   customTeams.js — pre-built custom franchises + logo options
   ============================================================ */

export const CUSTOM_TEAM_PRESETS = [
  {
    id: 'blizzard',
    city: 'Salt Lake City',
    name: 'Blizzard',
    abbr: 'SLC',
    state: 'Utah',
    market: 3,
    logo: 'assets/custom-teams/blizzard.png',
    colors: { primary: '#74D4FF', secondary: '#0B2545', accent: '#FFFFFF' },
    uniformColors: {
      home: { base: '#74D4FF', number: '#0B2545', trim: '#FFFFFF' },
      away: { base: '#FFFFFF', number: '#74D4FF', trim: '#0B2545' },
    },
  },
  {
    id: 'sol',
    city: 'Mexico City',
    name: 'Sol',
    abbr: 'MEX',
    state: 'Mexico',
    market: 5,
    logo: 'assets/custom-teams/sol.png',
    colors: { primary: '#FF7A1A', secondary: '#FFD23F', accent: '#0B1F3A' },
    uniformColors: {
      home: { base: '#FF7A1A', number: '#FFD23F', trim: '#0B1F3A' },
      away: { base: '#FFD23F', number: '#FF7A1A', trim: '#0B1F3A' },
    },
  },
  {
    id: 'monarchs',
    city: 'London',
    name: 'Monarchs',
    abbr: 'LDN',
    state: 'England',
    market: 5,
    logo: 'assets/custom-teams/monarchs.png',
    colors: { primary: '#8C96A3', secondary: '#D7263D', accent: '#20242B' },
    uniformColors: {
      home: { base: '#8C96A3', number: '#D7263D', trim: '#20242B' },
      away: { base: '#FFFFFF', number: '#8C96A3', trim: '#D7263D' },
    },
  },
  {
    id: 'beavers',
    city: 'Toronto',
    name: 'Beavers',
    abbr: 'TOR',
    state: 'Ontario',
    market: 4,
    logo: 'assets/custom-teams/beavers.png',
    colors: { primary: '#F26B1D', secondary: '#9E3B12', accent: '#26140B' },
    uniformColors: {
      home: { base: '#F26B1D', number: '#9E3B12', trim: '#26140B' },
      away: { base: '#FFFFFF', number: '#F26B1D', trim: '#9E3B12' },
    },
  },
  {
    id: 'bison',
    city: 'Oklahoma City',
    name: 'Bison',
    abbr: 'OKC',
    state: 'Oklahoma',
    market: 3,
    logo: 'assets/custom-teams/bison.png',
    colors: { primary: '#A61E2A', secondary: '#E6A532', accent: '#101B33' },
    uniformColors: {
      home: { base: '#A61E2A', number: '#E6A532', trim: '#101B33' },
      away: { base: '#FFFFFF', number: '#A61E2A', trim: '#E6A532' },
    },
  },
  {
    id: 'mustangs',
    city: 'Chicago',
    name: 'Mustangs',
    abbr: 'CHI',
    state: 'Illinois',
    market: 5,
    replaces: 'CHI',
    logo: 'assets/custom-teams/mustangs.png',
    colors: { primary: '#C8102E', secondary: '#9AA3AD', accent: '#101B33' },
    uniformColors: {
      home: { base: '#C8102E', number: '#9AA3AD', trim: '#101B33' },
      away: { base: '#9AA3AD', number: '#C8102E', trim: '#101B33' },
    },
  },
  {
    id: 'cobras',
    city: 'San Antonio',
    name: 'Cobras',
    abbr: 'SAN',
    state: 'Texas',
    market: 4,
    logo: 'assets/custom-teams/cobras.png',
    colors: { primary: '#5C3418', secondary: '#F2B233', accent: '#C9A26B' },
    uniformColors: {
      home: { base: '#4A2A12', number: '#F2B233', trim: '#C9A26B' },
      away: { base: '#F2B233', number: '#5C3418', trim: '#2A1A0C' },
    },
  },
  {
    id: 'generals',
    city: 'Syracuse',
    name: 'Generals',
    abbr: 'SYR',
    state: 'New York',
    market: 3,
    logo: 'assets/custom-teams/generals.png',
    colors: { primary: '#F37021', secondary: '#14213D', accent: '#F2B233' },
    uniformColors: {
      home: { base: '#F37021', number: '#14213D', trim: '#F2B233' },
      away: { base: '#FFFFFF', number: '#F37021', trim: '#14213D' },
    },
  },
  {
    id: 'grizzlies',
    city: 'Vancouver',
    name: 'Grizzlies',
    abbr: 'VAN',
    state: 'British Columbia',
    market: 4,
    logo: 'assets/custom-teams/grizzlies.png',
    colors: { primary: '#F26B1D', secondary: '#14213D', accent: '#FFFFFF' },
    uniformColors: {
      home: { base: '#F26B1D', number: '#14213D', trim: '#FFFFFF' },
      away: { base: '#FFFFFF', number: '#F26B1D', trim: '#14213D' },
    },
  },
];

export function customTeamPreset(id) {
  return CUSTOM_TEAM_PRESETS.find((p) => p.id === id) ?? null;
}

/* ------------------------------------------------------------
   Logo options for teams built from scratch
   Each mark is vector artwork stored as a "logo:<id>" token and
   rendered directly by widgets.js (and sent to Retro Bowl as SVG).
   ------------------------------------------------------------ */

const STAG = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
  <g stroke="#0B1220" stroke-width="22">
    <path d="M112 106 C98 88 84 76 74 54 M90 76 C78 84 64 84 52 76 M104 94 C92 100 84 112 82 126 M78 60 C68 50 64 38 66 26"/>
    <path d="M144 106 C158 88 172 76 182 54 M166 76 C178 84 192 84 204 76 M152 94 C164 100 172 112 174 126 M178 60 C188 50 192 38 190 26"/>
  </g>
  <g stroke="#F2B233" stroke-width="12">
    <path d="M112 106 C98 88 84 76 74 54 M90 76 C78 84 64 84 52 76 M104 94 C92 100 84 112 82 126 M78 60 C68 50 64 38 66 26"/>
    <path d="M144 106 C158 88 172 76 182 54 M166 76 C178 84 192 84 204 76 M152 94 C164 100 172 112 174 126 M178 60 C188 50 192 38 190 26"/>
  </g>
</g>
<g stroke="#0B1220" stroke-width="8" stroke-linejoin="round">
  <path d="M128 92 L160 116 L148 158 L128 204 L108 158 L96 116 Z" fill="#1D4ED8"/>
  <path d="M128 104 L148 120 L140 152 L128 180 L116 152 L108 120 Z" fill="#3B82F6" stroke="none"/>
</g>
<path d="M108 126 L122 132 L116 140 Z" fill="#FDE68A"/>
<path d="M148 126 L134 132 L140 140 Z" fill="#FDE68A"/>
<path d="M128 168 L138 180 L128 192 L118 180 Z" fill="#F8FAFC"/>`;

const CROWN = `<g stroke="#160D05" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
  <path d="M40 178 L30 78 L84 120 L128 52 L172 120 L226 78 L216 178 Z" fill="#F2B233"/>
  <path d="M40 178 L30 78 L84 120 L98 122 L72 178 Z" fill="#FCD34D" stroke="none"/>
  <path d="M52 184 H204 V218 H52 Z" fill="#B91C1C"/>
</g>
<circle cx="30" cy="74" r="11" fill="#E11D48" stroke="#160D05" stroke-width="7"/>
<circle cx="84" cy="116" r="9" fill="#E11D48" stroke="#160D05" stroke-width="7"/>
<circle cx="128" cy="48" r="13" fill="#E11D48" stroke="#160D05" stroke-width="7"/>
<circle cx="172" cy="116" r="9" fill="#E11D48" stroke="#160D05" stroke-width="7"/>
<circle cx="226" cy="74" r="11" fill="#E11D48" stroke="#160D05" stroke-width="7"/>
<circle cx="128" cy="201" r="12" fill="#F8FAFC" stroke="#160D05" stroke-width="6"/>
<circle cx="88" cy="201" r="6" fill="#FDE68A"/>
<circle cx="168" cy="201" r="6" fill="#FDE68A"/>`;

const SPARTAN = `<g stroke="#120C06" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
  <path d="M128 20 C184 20 222 58 220 114 C198 88 170 78 128 78 C86 78 58 88 36 114 C34 58 72 20 128 20 Z" fill="#DC2626"/>
  <path d="M64 114 C64 70 92 50 128 50 C164 50 192 70 192 114 V160 L168 190 H88 L64 160 Z" fill="#C9972F"/>
</g>
<path d="M70 86 C94 68 162 68 186 86" fill="none" stroke="#F2B233" stroke-width="12" stroke-linecap="round"/>
<path d="M96 120 L122 120 L118 144 L94 140 Z" fill="#17110A"/>
<path d="M160 120 L134 120 L138 144 L162 140 Z" fill="#17110A"/>
<path d="M118 112 H138 V186 H118 Z" fill="#17110A"/>
<circle cx="92" cy="138" r="5" fill="#FDE68A"/>
<circle cx="164" cy="138" r="5" fill="#FDE68A"/>`;

const ANCHOR = `<circle cx="128" cy="128" r="112" fill="#0B2E4F"/>
<circle cx="128" cy="128" r="112" fill="none" stroke="#14B8A6" stroke-width="10"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
  <g stroke="#061826" stroke-width="30">
    <circle cx="128" cy="66" r="20"/>
    <path d="M128 96 V210"/>
    <path d="M74 126 H182"/>
    <path d="M54 152 C62 198 92 222 128 222 C164 222 194 198 202 152"/>
  </g>
  <g stroke="#E2E8F0" stroke-width="15">
    <circle cx="128" cy="66" r="20"/>
    <path d="M128 96 V210"/>
    <path d="M74 126 H182"/>
    <path d="M54 152 C62 198 92 222 128 222 C164 222 194 198 202 152"/>
  </g>
  <path d="M54 152 L32 146 L68 132 Z" fill="#14B8A6" stroke="#061826" stroke-width="6"/>
  <path d="M202 152 L224 146 L188 132 Z" fill="#14B8A6" stroke="#061826" stroke-width="6"/>
  <path d="M128 74 L142 92 L128 108 L114 92 Z" fill="#14B8A6" stroke="#061826" stroke-width="5"/>
</g>`;

const TRIDENT = `<path d="M128 12 L224 52 V166 L128 244 L32 166 V52 Z" fill="#064E3B" stroke="#0A1F17" stroke-width="8" stroke-linejoin="round"/>
<path d="M128 26 L210 60 V160 L128 226 L46 160 V60 Z" fill="none" stroke="#10B981" stroke-width="5" opacity=".7"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
  <g stroke="#0A1F17" stroke-width="26">
    <path d="M128 70 V208"/>
    <path d="M76 76 V116 C76 146 100 160 128 160 C156 160 180 146 180 116 V76"/>
  </g>
  <g stroke="#F2B233" stroke-width="14">
    <path d="M128 70 V208"/>
    <path d="M76 76 V116 C76 146 100 160 128 160 C156 160 180 146 180 116 V76"/>
  </g>
  <g fill="#F2B233" stroke="#0A1F17" stroke-width="6">
    <path d="M128 28 L146 74 H110 Z"/>
    <path d="M76 38 L96 80 H56 Z"/>
    <path d="M180 38 L200 80 H160 Z"/>
  </g>
</g>`;

const ROCKET = `<g stroke="#0A1630" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
  <path d="M104 178 C104 204 116 224 128 242 C140 224 152 204 152 178 Z" fill="#F59E0B"/>
  <path d="M92 130 L58 188 L96 176 Z" fill="#F97316"/>
  <path d="M164 130 L198 188 L160 176 Z" fill="#F97316"/>
  <path d="M128 20 C164 50 180 92 172 146 L160 178 H96 L84 146 C76 92 92 50 128 20 Z" fill="#F8FAFC"/>
  <path d="M128 20 C148 38 162 58 168 86 H88 C94 58 108 38 128 20 Z" fill="#DC2626"/>
  <path d="M98 164 H158 V180 H98 Z" fill="#94A3B8"/>
</g>
<circle cx="128" cy="112" r="22" fill="#0EA5E9" stroke="#0A1630" stroke-width="9"/>
<path d="M118 104 C122 98 130 96 136 98" fill="none" stroke="#BAE6FD" stroke-width="6" stroke-linecap="round"/>
<path d="M114 190 C114 206 122 218 128 230 C134 218 142 206 142 190 Z" fill="#FEF08A"/>`;

const STORM = `<path d="M56 132 C34 132 22 116 28 98 C34 80 54 72 72 78 C82 54 108 42 132 54 C150 38 180 44 190 70 C216 64 238 82 236 106 C234 122 220 132 202 130 Z" fill="#E2E8F0" stroke="#0B1220" stroke-width="10" stroke-linejoin="round"/>
<path d="M150 118 L90 184 H124 L104 244 L184 160 H144 L166 118 Z" fill="#FACC15" stroke="#0B1220" stroke-width="9" stroke-linejoin="round"/>
<circle cx="76" cy="106" r="9" fill="#94A3B8"/>
<circle cx="118" cy="88" r="11" fill="#94A3B8"/>
<circle cx="162" cy="100" r="9" fill="#94A3B8"/>
<circle cx="204" cy="102" r="10" fill="#94A3B8"/>`;

const SUMMIT = `<circle cx="188" cy="62" r="24" fill="#FACC15"/>
<g stroke="#082F49" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
  <path d="M16 208 L96 76 L134 140 L166 96 L240 208 Z" fill="#38BDF8"/>
  <path d="M96 76 L124 122 L104 112 L90 130 L72 108 Z" fill="#F8FAFC" stroke-width="6"/>
  <path d="M166 96 L192 140 L172 128 L158 148 L142 122 Z" fill="#F8FAFC" stroke-width="6"/>
  <path d="M16 208 L46 160 L78 180 L110 154 L142 182 L176 158 L208 184 L240 208 Z" fill="#0C4A6E"/>
</g>
<path d="M34 222 H222" stroke="#7DD3FC" stroke-width="8" stroke-linecap="round"/>`;

const SWORDS = `<path d="M128 12 L214 46 V132 C214 184 176 222 128 244 C80 222 42 184 42 132 V46 Z" fill="#7F1D1D" stroke="#0B1220" stroke-width="10" stroke-linejoin="round"/>
<path d="M128 26 L200 55 V131 C200 175 168 208 128 228 C88 208 56 175 56 131 V55 Z" fill="#991B1B" stroke="#F2B233" stroke-width="6"/>
<g stroke="#0B1220" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
  <g transform="rotate(-42 128 128)">
    <path d="M116 30 L140 30 L135 164 L128 180 L121 164 Z" fill="#E2E8F0"/>
    <rect x="98" y="158" width="60" height="16" rx="7" fill="#F2B233"/>
    <rect x="119" y="174" width="18" height="46" fill="#78350F"/>
    <circle cx="128" cy="226" r="13" fill="#F2B233"/>
  </g>
  <g transform="rotate(42 128 128)">
    <path d="M116 30 L140 30 L135 164 L128 180 L121 164 Z" fill="#F1F5F9"/>
    <rect x="98" y="158" width="60" height="16" rx="7" fill="#F2B233"/>
    <rect x="119" y="174" width="18" height="46" fill="#78350F"/>
    <circle cx="128" cy="226" r="13" fill="#F2B233"/>
  </g>
</g>`;

const COMET = `<g fill="none" stroke-linecap="round">
  <path d="M136 104 C100 122 72 152 42 196" stroke="#0B1220" stroke-width="26"/>
  <path d="M158 122 C124 148 98 180 80 224" stroke="#0B1220" stroke-width="22"/>
  <path d="M116 92 C82 106 54 130 26 164" stroke="#0B1220" stroke-width="20"/>
  <path d="M136 104 C100 122 72 152 42 196" stroke="#22D3EE" stroke-width="14"/>
  <path d="M158 122 C124 148 98 180 80 224" stroke="#818CF8" stroke-width="11"/>
  <path d="M116 92 C82 106 54 130 26 164" stroke="#A78BFA" stroke-width="10"/>
</g>
<path d="M168 44 L178.6 73.4 L209.8 74.4 L185.1 93.6 L193.9 123.6 L168 106 L142.1 123.6 L150.9 93.6 L126.2 74.4 L157.4 73.4 Z" fill="#FACC15" stroke="#0B1220" stroke-width="9" stroke-linejoin="round"/>
<circle cx="196" cy="44" r="7" fill="#FDE68A"/>
<circle cx="94" cy="70" r="6" fill="#A5F3FC"/>
<circle cx="196" cy="178" r="5" fill="#C4B5FD"/>
<circle cx="60" cy="196" r="4" fill="#FDE68A"/>`;

const HAWK = `<g stroke="#160A0A" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
  <path d="M108 106 C84 78 54 62 20 62 L42 84 L22 94 L52 102 L38 118 L70 118 L60 134 L100 132 Z" fill="#7F1D1D"/>
  <path d="M148 106 C172 78 202 62 236 62 L214 84 L234 94 L204 102 L218 118 L186 118 L196 134 L156 132 Z" fill="#7F1D1D"/>
  <path d="M128 70 C154 70 172 90 172 114 C172 140 154 162 128 176 C102 162 84 140 84 114 C84 90 102 70 128 70 Z" fill="#F8FAFC"/>
</g>
<path d="M86 100 L114 92 L108 114 Z" fill="#7F1D1D"/>
<path d="M170 100 L142 92 L148 114 Z" fill="#7F1D1D"/>
<circle cx="108" cy="110" r="6" fill="#0B1220"/>
<circle cx="148" cy="110" r="6" fill="#0B1220"/>
<path d="M104 132 L128 118 L152 132 L128 154 Z" fill="#F2B233" stroke="#160A0A" stroke-width="6" stroke-linejoin="round"/>
<path d="M44 76 L92 108" stroke="#F2B233" stroke-width="7" stroke-linecap="round" fill="none"/>
<path d="M212 76 L164 108" stroke="#F2B233" stroke-width="7" stroke-linecap="round" fill="none"/>`;

const WOLF = `<g stroke="#0A1220" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
  <path d="M58 92 L44 20 L102 62 Z" fill="#1E3A5F"/>
  <path d="M198 92 L212 20 L154 62 Z" fill="#1E3A5F"/>
  <path d="M128 58 L198 86 L184 148 L128 218 L72 148 L58 86 Z" fill="#1E3A5F"/>
</g>
<path d="M68 72 L60 38 L86 58 Z" fill="#93C5FD"/>
<path d="M188 72 L196 38 L170 58 Z" fill="#93C5FD"/>
<path d="M128 62 L72 148 L128 166 Z" fill="#2F5590"/>
<path d="M128 62 L184 148 L128 166 Z" fill="#274A7E"/>
<path d="M128 126 L160 162 L128 218 L96 162 Z" fill="#E2E8F0"/>
<path d="M84 118 L112 106 L108 130 Z" fill="#67E8F9"/>
<path d="M172 118 L144 106 L148 130 Z" fill="#67E8F9"/>
<path d="M116 190 L140 190 L128 208 Z" fill="#0A1220"/>
<path d="M128 156 L138 170 L128 184 L118 170 Z" fill="#0A1220" opacity=".85"/>`;

const LOGO_DEFS = [
  { id: 'stag', name: 'Stag', svg: STAG },
  { id: 'crown', name: 'Crown', svg: CROWN },
  { id: 'spartan', name: 'Spartan', svg: SPARTAN },
  { id: 'anchor', name: 'Anchor', svg: ANCHOR },
  { id: 'trident', name: 'Trident', svg: TRIDENT },
  { id: 'rocket', name: 'Rocket', svg: ROCKET },
  { id: 'storm', name: 'Storm', svg: STORM },
  { id: 'summit', name: 'Summit', svg: SUMMIT },
  { id: 'swords', name: 'Swords', svg: SWORDS },
  { id: 'comet', name: 'Comet', svg: COMET },
  { id: 'hawk', name: 'Hawk', svg: HAWK },
  { id: 'wolf', name: 'Wolf', svg: WOLF },
];

/** Ready-made logo artwork offered when building a team from scratch. */
export const CUSTOM_LOGO_OPTIONS = LOGO_DEFS.map((d) => ({
  id: d.id,
  name: d.name,
  logo: `logo:${d.id}`,
}));

export function customLogoOption(logo) {
  const token = String(logo ?? '');
  if (!token.startsWith('logo:')) return null;
  const id = token.slice(5);
  return CUSTOM_LOGO_OPTIONS.find((o) => o.id === id) ?? null;
}

/** Inner SVG markup (viewBox 0 0 256 256) for a built-in logo token. */
export function customLogoSvg(logo) {
  const token = String(logo ?? '');
  if (!token.startsWith('logo:')) return null;
  const id = token.slice(5);
  return LOGO_DEFS.find((d) => d.id === id)?.svg ?? null;
}
