import type { CardDefinition, CardId } from '../game/data';

let artCounter = 0;

/**
 * Standalone SVG of just the card character (no card background or frame).
 * The arena uses it as the unit and building art.
 */
export function cardCharacterSvg(card: CardDefinition): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160" width="120" height="160">${emblem(card.id, card.ink)}</svg>`;
}

/** Simple built-in card art. Fills the whole card face; app.ts adds the name and cost. */
export function cardArt(card: CardDefinition, className = 'card-art'): string {
  artCounter += 1;
  const uid = `kg-art-${artCounter}`;
  const ink = card.ink;
  const body = emblem(card.id, ink);
  return `
    <svg class="${className}" viewBox="0 0 120 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="${uid}-bg" cx="28%" cy="16%" r="95%">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".42"/>
          <stop offset=".52" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="1" stop-color="${ink}" stop-opacity=".34"/>
        </radialGradient>
        <radialGradient id="${uid}-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".55"/>
          <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="120" height="160" fill="${card.color}"/>
      <rect width="120" height="160" fill="url(#${uid}-bg)"/>
      ${body}
    </svg>
  `;
}

function emblem(id: CardId, i: string): string {
  switch (id) {
    case 'ember-hatchling':
      return `
        <path d="M60 16 C68 34 82 36 78 54 C90 46 96 34 94 22 C108 38 106 62 90 72 L30 72 C14 62 12 38 26 22 C24 34 30 46 42 54 C38 36 52 34 60 16 Z"
          fill="#FFD166" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M60 34 C64 44 72 46 70 56 C78 52 80 44 80 38 C88 48 84 60 72 64 L48 64 C36 60 32 48 40 38 C40 44 42 52 50 56 C48 46 56 44 60 34 Z"
          fill="#FF6B2C" opacity=".85"/>
        <polygon points="27,60 8,30 38,46" fill="#FFB066" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <polygon points="93,60 112,30 82,46" fill="#FFB066" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="60" cy="92" r="34" fill="#FFB066" stroke="${i}" stroke-width="5"/>
        <circle cx="60" cy="96" r="34" fill="none" stroke="#ffffff" stroke-opacity=".18" stroke-width="10"/>
        <ellipse cx="47" cy="84" rx="10" ry="11" fill="#FFF7E8" stroke="${i}" stroke-width="3"/>
        <ellipse cx="73" cy="84" rx="10" ry="11" fill="#FFF7E8" stroke="${i}" stroke-width="3"/>
        <ellipse cx="49" cy="86" rx="4.2" ry="6" fill="${i}"/>
        <ellipse cx="71" cy="86" rx="4.2" ry="6" fill="${i}"/>
        <circle cx="47" cy="82" r="1.6" fill="#ffffff"/>
        <circle cx="69" cy="82" r="1.6" fill="#ffffff"/>
        <path d="M52 108 Q60 103 68 108 L66 116 Q60 121 54 116 Z" fill="${i}" fill-opacity=".28"/>
        <circle cx="55" cy="110" r="2" fill="${i}"/>
        <circle cx="65" cy="110" r="2" fill="${i}"/>
        <polygon points="50,118 54,118 52,126" fill="#FFF7E8" stroke="${i}" stroke-width="2"/>
        <polygon points="66,118 70,118 68,126" fill="#FFF7E8" stroke="${i}" stroke-width="2"/>
        <ellipse cx="60" cy="138" rx="32" ry="8" fill="${i}" opacity=".2"/>
      `;

    case 'ironhide-calf':
      return `
        <path d="M28 70 L6 38 L38 50 Z" fill="#BAE6FD" stroke="${i}" stroke-width="5" stroke-linejoin="round"/>
        <path d="M92 70 L114 38 L82 50 Z" fill="#BAE6FD" stroke="${i}" stroke-width="5" stroke-linejoin="round"/>
        <path d="M20 64 L30 48 L44 56 Z" fill="#7DD3FC" stroke="${i}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M100 64 L90 48 L76 56 Z" fill="#7DD3FC" stroke="${i}" stroke-width="3" stroke-linejoin="round"/>
        <rect x="18" y="50" width="84" height="82" rx="30" fill="#7DD3FC" stroke="${i}" stroke-width="5"/>
        <path d="M32 62 Q60 50 88 62" fill="none" stroke="${i}" stroke-opacity=".35" stroke-width="4" stroke-linecap="round"/>
        <path d="M60 54 L60 92 M38 76 Q60 86 82 76" fill="none" stroke="${i}" stroke-opacity=".3" stroke-width="4" stroke-linecap="round"/>
        <path d="M44 96 Q60 88 76 96 L76 114 Q60 128 44 114 Z" fill="${i}" fill-opacity=".22" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="41" cy="82" r="9" fill="#F5FBFF" stroke="${i}" stroke-width="3"/>
        <circle cx="79" cy="82" r="9" fill="#F5FBFF" stroke="${i}" stroke-width="3"/>
        <circle cx="43" cy="83" r="4" fill="${i}"/>
        <circle cx="77" cy="83" r="4" fill="${i}"/>
        <circle cx="41.5" cy="79.5" r="1.5" fill="#ffffff"/>
        <circle cx="75.5" cy="79.5" r="1.5" fill="#ffffff"/>
        <ellipse cx="54" cy="108" rx="3" ry="4" fill="${i}"/>
        <ellipse cx="66" cy="108" rx="3" ry="4" fill="${i}"/>
        <path d="M22 108 Q28 118 40 120 M98 108 Q92 118 80 120" fill="none" stroke="${i}" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="60" cy="140" rx="36" ry="8" fill="${i}" opacity=".22"/>
      `;

    case 'spore-sniper':
      return `
        <rect x="48" y="84" width="26" height="54" rx="11" fill="#D8C8FF" stroke="${i}" stroke-width="5"/>
        <path d="M48 100 Q61 106 74 100 M48 116 Q61 122 74 116" fill="none" stroke="${i}" stroke-opacity=".35" stroke-width="3"/>
        <path d="M14 78 C14 26 106 26 106 78 Q61 92 14 78 Z" fill="#D8C8FF" stroke="${i}" stroke-width="5" stroke-linejoin="round"/>
        <path d="M14 78 Q61 92 106 78 Q61 84 14 78 Z" fill="${i}" fill-opacity=".18"/>
        <path d="M30 70 Q40 44 58 40 M70 40 Q88 46 96 64" fill="none" stroke="#ffffff" stroke-opacity=".5" stroke-width="6" stroke-linecap="round"/>
        <circle cx="34" cy="58" r="6" fill="#ffffff" fill-opacity=".38"/>
        <circle cx="86" cy="52" r="8" fill="#ffffff" fill-opacity=".32"/>
        <circle cx="72" cy="68" r="4" fill="#ffffff" fill-opacity=".34"/>
        <circle cx="60" cy="70" r="17" fill="#FFFFFF" stroke="${i}" stroke-width="4"/>
        <circle cx="61" cy="71" r="9" fill="#3B1F6E"/>
        <circle cx="61" cy="71" r="4.5" fill="${i}"/>
        <circle cx="58" cy="67" r="3" fill="#ffffff"/>
        <path d="M86 86 L112 112" stroke="${i}" stroke-width="8" stroke-linecap="round"/>
        <path d="M86 86 L112 112" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="114" cy="114" r="7" fill="#F5F0FF" stroke="${i}" stroke-width="3"/>
        <circle cx="114" cy="114" r="3" fill="#A78BFA"/>
        <ellipse cx="61" cy="142" rx="32" ry="8" fill="${i}" opacity=".22"/>
      `;

    case 'shellback-brute':
      return `
        <path d="M12 108 C12 34 108 34 108 108 Z" fill="#FFE27A" stroke="${i}" stroke-width="6" stroke-linejoin="round"/>
        <path d="M60 42 L60 108 M32 54 Q44 78 40 108 M88 54 Q76 78 80 108 M20 84 Q60 70 100 84" fill="none" stroke="${i}" stroke-opacity=".35" stroke-width="4"/>
        <polygon points="60,28 70,46 50,46" fill="#FFF3C4" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <polygon points="30,48 44,54 28,66" fill="#FFF3C4" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <polygon points="90,48 76,54 92,66" fill="#FFF3C4" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M12 100 Q60 86 108 100 L108 122 Q60 140 12 122 Z" fill="${i}" fill-opacity=".88"/>
        <circle cx="42" cy="112" r="7" fill="#FF8A4C"/>
        <circle cx="78" cy="112" r="7" fill="#FF8A4C"/>
        <circle cx="42" cy="112" r="3" fill="#FFF3C4"/>
        <circle cx="78" cy="112" r="3" fill="#FFF3C4"/>
        <path d="M46 126 Q60 134 74 126" fill="none" stroke="#FFE27A" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="60" cy="142" rx="40" ry="8" fill="${i}" opacity=".22"/>
      `;

    case 'meteor-call':
      return `
        <path d="M20 34 C34 22 58 26 66 40 C76 26 96 34 92 50 C82 44 74 48 68 58 L40 58 C34 46 26 42 20 34 Z" fill="#FFB347" opacity=".85"/>
        <path d="M38 20 C50 10 70 14 76 28 C86 18 100 28 94 42 C84 36 78 42 72 52 L46 50 C42 38 36 32 38 20 Z" fill="#FFE08A" opacity=".8"/>
        <path d="M26 74 L52 62 M18 96 L48 82 M30 112 L52 100" stroke="#FFD166" stroke-width="9" stroke-linecap="round" opacity=".75"/>
        <path d="M26 74 L52 62 M18 96 L48 82 M30 112 L52 100" stroke="#FF8A4C" stroke-width="4" stroke-linecap="round"/>
        <path d="M58 48 L92 54 L102 76 L94 104 L70 118 L46 110 L38 86 L44 62 Z" fill="#4A0A12" stroke="${i}" stroke-width="5" stroke-linejoin="round"/>
        <path d="M58 48 L92 54 L102 76 L70 78 L44 62 Z" fill="#FF8A4C" opacity=".28"/>
        <circle cx="62" cy="74" r="9" fill="#FF8A4C" fill-opacity=".55"/>
        <circle cx="82" cy="94" r="6" fill="#FFD166" fill-opacity=".6"/>
        <circle cx="60" cy="100" r="4" fill="#FFD166" fill-opacity=".5"/>
        <path d="M58 48 L70 78 L102 76" fill="none" stroke="${i}" stroke-opacity=".4" stroke-width="3"/>
        <path d="M18 24 L26 14 L30 26 L22 32 Z" fill="#FFE08A"/>
        <path d="M100 24 L108 34 L98 38 L94 28 Z" fill="#FFE08A"/>
        <ellipse cx="66" cy="128" rx="34" ry="8" fill="#3A0A12" opacity=".3"/>
      `;

    case 'rift-toss':
      return `
        <ellipse cx="60" cy="82" rx="46" ry="56" fill="#3A0618" stroke="${i}" stroke-width="5"/>
        <ellipse cx="60" cy="82" rx="34" ry="43" fill="none" stroke="#FF6B8B" stroke-width="7" stroke-linecap="round" stroke-dasharray="52 22" opacity=".9"/>
        <ellipse cx="60" cy="82" rx="20" ry="27" fill="#12030A" stroke="${i}" stroke-width="3"/>
        <path d="M60 58 C72 64 74 82 64 96" fill="none" stroke="#FF6B8B" stroke-width="4" stroke-linecap="round"/>
        <path d="M50 68 Q60 60 70 68 L68 84 Q60 92 52 84 Z" fill="#FF8A4C" stroke="${i}" stroke-width="3" stroke-linejoin="round"/>
        <ellipse cx="60" cy="76" rx="4" ry="8" fill="${i}"/>
        <path d="M44 34 Q60 18 78 30 M84 44 Q100 58 96 78 M76 128 Q58 142 40 128 M34 112 Q18 96 24 72" fill="none" stroke="${i}" stroke-opacity=".55" stroke-width="4" stroke-linecap="round"/>
        <path d="M14 48 L22 44 L20 54 Z" fill="${i}" opacity=".8"/>
        <path d="M102 112 L110 116 L100 120 Z" fill="${i}" opacity=".8"/>
        <path d="M96 26 L104 22 L102 32 Z" fill="#FF8A4C"/>
        <path d="M22 124 L30 128 L20 132 Z" fill="#FF8A4C"/>
        <ellipse cx="60" cy="140" rx="34" ry="8" fill="#12030A" opacity=".35"/>
      `;

    case 'mending-spring':
      return `
        <path d="M18 112 C4 96 8 72 26 62 C28 82 26 98 18 112 Z" fill="#A3E635" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M102 112 C116 96 112 72 94 62 C92 82 94 98 102 112 Z" fill="#A3E635" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M30 66 C34 84 32 98 22 110 M90 66 C86 84 88 98 98 110" fill="none" stroke="${i}" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/>
        <circle cx="60" cy="88" r="38" fill="#8FF0BC" stroke="${i}" stroke-width="5"/>
        <circle cx="60" cy="88" r="28" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="3"/>
        <circle cx="60" cy="88" r="15" fill="#2FBF71" fill-opacity=".35"/>
        <rect x="51" y="62" width="18" height="52" rx="6" fill="#FFFFFF" stroke="${i}" stroke-width="4"/>
        <rect x="34" y="79" width="52" height="18" rx="6" fill="#FFFFFF" stroke="${i}" stroke-width="4"/>
        <path d="M60 26 C68 38 72 46 68 54 C64 60 56 60 52 54 C48 46 52 38 60 26 Z" fill="#BAE6FD" stroke="${i}" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="28" cy="40" r="4" fill="#ffffff" fill-opacity=".6"/>
        <circle cx="94" cy="42" r="5" fill="#ffffff" fill-opacity=".55"/>
        <ellipse cx="60" cy="136" rx="36" ry="8" fill="${i}" opacity=".2"/>
      `;

    case 'decoy-totem':
      return `
        <rect x="14" y="76" width="92" height="12" rx="6" fill="#C6F45B" stroke="${i}" stroke-width="4"/>
        <path d="M14 70 L6 82 L14 94 M106 70 L114 82 L106 94" fill="none" stroke="${i}" stroke-width="4" stroke-linecap="round"/>
        <polygon points="40,40 26,14 54,26" fill="#D9FF7A" stroke="${i}" stroke-width="5" stroke-linejoin="round"/>
        <polygon points="80,40 94,14 66,26" fill="#D9FF7A" stroke="${i}" stroke-width="5" stroke-linejoin="round"/>
        <rect x="38" y="24" width="44" height="112" rx="10" fill="#C6F45B" stroke="${i}" stroke-width="5"/>
        <path d="M38 52 Q60 58 82 52 M38 102 Q60 108 82 102 M38 122 Q60 128 82 122" fill="none" stroke="${i}" stroke-opacity=".35" stroke-width="4"/>
        <circle cx="50" cy="68" r="9" fill="#FFFFFF" stroke="${i}" stroke-width="3"/>
        <circle cx="70" cy="68" r="9" fill="#FFFFFF" stroke="${i}" stroke-width="3"/>
        <circle cx="51" cy="69" r="4" fill="${i}"/>
        <circle cx="69" cy="69" r="4" fill="${i}"/>
        <rect x="46" y="86" width="28" height="14" rx="5" fill="${i}"/>
        <rect x="51" y="88" width="5" height="6" fill="#C6F45B"/>
        <rect x="59" y="88" width="5" height="6" fill="#C6F45B"/>
        <rect x="67" y="88" width="4" height="6" fill="#C6F45B"/>
        <path d="M38 34 L28 28 M38 40 L28 42 M82 34 L92 28 M82 40 L92 42" stroke="#F5D76E" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="60" cy="142" rx="34" ry="8" fill="${i}" opacity=".22"/>
      `;

    default:
      return '';
  }
}
