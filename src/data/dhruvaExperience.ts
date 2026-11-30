export type SourceLayerKind =
  | 'primary-source'
  | 'other-scripture'
  | 'commentary'
  | 'retelling'
  | 'ananta-adaptation';

export interface SourceLayerEntry {
  layer: SourceLayerKind;
  label: string;
  text: string;
  reference?: string;
  verified: boolean;
  sourceUrl?: string;
  variants?: string[];
  needsReview?: boolean;
}

export type DhruvaBeatId = 'court' | 'madhuvana' | 'narada' | 'tapasya' | 'polestar';

export interface CinematicScene {
  id: string;
  beatId: DhruvaBeatId;
  order: number;
  stageName: string;
  devanagariTitle: string;
  environment: 'palace-court' | 'madhuvana-forest' | 'narada-darshan' | 'tapasya-fire' | 'polestar-sky';
  /** Single short subtitle line (max ~14 words) shown during the beat. */
  subtitle: string;
  /** Optional voice-over slot ID: looks for /audio/vo/<voId>.mp3 if supplied. */
  voId: string;
  /** Full retelling narration shown only inside ScripturalDrawer. */
  narration: string;
  sanskritVerse: string;
  scriptureReference: string;
  verified: boolean;
  sourceUrl?: string;
  sourceLayers: SourceLayerEntry[];
  interactionPrompt: string;
  interactionType: 'follow-out' | 'lantern-mist' | 'reach-sound' | 'stay-still' | 'rotate-sky';
  soundCue: 'court-echo' | 'forest-night' | 'veena-chime' | 'tapasya-drone' | 'cosmic-harps';
  dialogue?: {
    speaker: string;
    text: string;
  }[];
}

/**
 * When a verse has not yet been verified against Gita Press / Vedabase,
 * strip precise verse/chapter numbers from display so unverified citations
 * are never presented as authoritative.
 */
export function formatVerseForDisplay(verse: string, verified: boolean): string {
  if (verified) return verse;
  return verse.replace(/\s*\([^)]*\d+[^)]*\)\s*$/, '').trim();
}

export function formatReferenceForDisplay(reference: string, verified: boolean): string {
  if (verified) return reference;
  const baseText = reference.replace(/\s*\d+[\d.:–-]*.*$/, '').trim();
  return baseText ? `${baseText} (citation pending verification)` : 'Citation pending verification';
}

export const DHRUVA_CINEMATIC_STORY: {
  title: string;
  devanagari: string;
  canonicalSource: string;
  synopsis: string;
  scenes: CinematicScene[];
} = {
  title: 'Dhruva Maharaj',
  devanagari: 'ध्रुवचरितम् — दृढसङ्कल्पः',
  canonicalSource: 'Srimad Bhagavatam (citation pending verification)',
  synopsis:
    'A five-year-old prince, pierced by harsh words in his father’s court, leaves for the forest of Madhuvana. Guided by Narada Muni, his austerity stills his breath until he beholds the Lord and attains Dhruva-Loka.',
  scenes: [
    {
      id: 'scene-1-court',
      beatId: 'court',
      order: 1,
      stageName: 'The Court',
      devanagariTitle: 'उत्तानपादसभा',
      environment: 'palace-court',
      subtitle: 'Pierced by harsh words, a five-year-old prince steps out into the night.',
      voId: 'dhruva-1-court',
      narration:
        'In the royal hall of King Uttanapada, young Prince Dhruva approached to sit upon his father\'s lap. Queen Suruchi turned him away with sharp words, telling him to seek the forest and worship the Supreme Lord if he desired an exalted place. His mother Suniti counselled him to hold no malice and take shelter of Lord Hari.',
      sanskritVerse: 'न वत्स नृपतेर्धिष्ण्यं भवानारोढुमर्हति। न गृहीतो यदालम्भो ममोदरसमुद्भवः॥ (SB 4.8.10)',
      scriptureReference: 'Srimad Bhagavatam 4.8.10–14',
      verified: false,
      sourceLayers: [
        {
          layer: 'primary-source',
          label: 'Srimad Bhagavatam',
          reference: 'Srimad Bhagavatam 4.8.10–14',
          text: 'न वत्स नृपतेर्धिष्ण्यं भवानारोढुमर्हति। न गृहीतो यदालम्भो ममोदरसमुद्भवः॥ (SB 4.8.10)',
          verified: false,
        },
        {
          layer: 'other-scripture',
          label: 'Vishnu Purana',
          reference: 'Vishnu Purana, Book 1',
          text: 'Also narrated in the Vishnu Purana (Book 1), where Dhruva leaves his father’s palace after Suruchi’s rebuke and Suniti’s gentle counsel.',
          verified: false,
          needsReview: true,
        },
        {
          layer: 'retelling',
          label: 'Narrative Retelling',
          text: 'In the royal hall of King Uttanapada, young Prince Dhruva approached his father’s lap and was turned away by Queen Suruchi. His mother Suniti urged him to hold no malice and seek shelter in Lord Hari.',
          verified: false,
          needsReview: true,
        },
        {
          layer: 'ananta-adaptation',
          label: 'Ananta Visual Adaptation',
          text: 'Presented as a threshold of warm court light giving way to indigo night; the visitor follows the child outward rather than reading dialogue cards.',
          verified: true,
        },
      ],
      interactionPrompt: 'Follow him out',
      interactionType: 'follow-out',
      soundCue: 'court-echo',
      dialogue: [
        {
          speaker: 'Suruchi',
          text: 'Aspire not for the throne, child! Worship the Supreme Lord Hari through severe penance if you seek sovereign glory.',
        },
        {
          speaker: 'Mother Suniti',
          text: 'My child, do not hold malice against anyone. Suruchi spoke harsh words, yet her counsel is true: Lord Hari alone dispels all sorrows. Take shelter of His lotus feet.',
        },
      ],
    },
    {
      id: 'scene-2-forest',
      beatId: 'madhuvana',
      order: 2,
      stageName: 'Madhuvana',
      devanagariTitle: 'मधुवनप्रवेशः',
      environment: 'madhuvana-forest',
      subtitle: 'Along the dark Yamuna bank, the quiet forest of Madhuvana opens.',
      voId: 'dhruva-2-madhuvana',
      narration:
        'Armed with unyielding resolve and his mother’s blessing, the five-year-old prince marched alone into the wilderness of Madhuvana on the banks of the Yamuna.',
      sanskritVerse: 'तात गच्छ ध्रुवं भद्रं ते यमुनायास्तटं शुचि। पुण्यं मधुवनं यत्र सांनिध्यं नित्यदा हरेः॥ (SB 4.8.42)',
      scriptureReference: 'Srimad Bhagavatam 4.8.42',
      verified: false,
      sourceLayers: [
        {
          layer: 'primary-source',
          label: 'Srimad Bhagavatam',
          reference: 'Srimad Bhagavatam 4.8.42',
          text: 'तात गच्छ ध्रुवं भद्रं ते यमुनायास्तटं शुचि। पुण्यं मधुवनं यत्र सांनिध्यं नित्यदा हरेः॥ (SB 4.8.42)',
          verified: false,
        },
        {
          layer: 'retelling',
          label: 'Narrative Retelling',
          text: 'The child enters the dense forest of Madhuvana along the Yamuna to seek the presence of Lord Hari.',
          verified: false,
          needsReview: true,
        },
        {
          layer: 'ananta-adaptation',
          label: 'Ananta Visual Adaptation',
          text: 'The visitor moves a soft lantern-light across the night mist to reveal the forest path.',
          verified: true,
        },
      ],
      interactionPrompt: 'Move gently to part the mist',
      interactionType: 'lantern-mist',
      soundCue: 'forest-night',
    },
    {
      id: 'scene-3-narada',
      beatId: 'narada',
      order: 3,
      stageName: 'Narada',
      devanagariTitle: 'देवर्षिदर्शनम्',
      environment: 'narada-darshan',
      subtitle: 'Om Namo Bhagavate Vasudevaya — the sage’s mantra reaches his heart.',
      voId: 'dhruva-3-narada',
      narration:
        'Testing the child’s determination, Devarshi Narada appeared with his veena. Finding Dhruva’s resolve unshaken, the sage blessed him and transmitted the twelve-syllable Vasudeva mantra.',
      sanskritVerse: 'ॐ नमो भगवते वासुदेवाय। जपस्त्वयं वन्द्यतमो मन्त्रः सर्वार्थसाधकः॥',
      scriptureReference: 'Srimad Bhagavatam 4.8.54',
      verified: false,
      sourceLayers: [
        {
          layer: 'primary-source',
          label: 'Srimad Bhagavatam',
          reference: 'Srimad Bhagavatam 4.8.54',
          text: 'ॐ नमो भगवते वासुदेवाय। जपस्त्वयं वन्द्यतमो मन्त्रः सर्वार्थसाधकः॥',
          verified: false,
        },
        {
          layer: 'other-scripture',
          label: 'Vishnu Purana Variant',
          text: 'In the Vishnu Purana account, Dhruva is instructed by the Seven Sages (Saptarishi) before commencing his austerity in Madhuvana.',
          verified: false,
          variants: ['Srimad Bhagavatam: instructed by Devarshi Narada', 'Vishnu Purana: instructed by the Saptarishi'],
          needsReview: true,
        },
        {
          layer: 'retelling',
          label: 'Narrative Retelling',
          text: 'Devarshi Narada tests the boy’s resolve and imparts the twelve-syllable mantra: Om Namo Bhagavate Vasudevaya.',
          verified: false,
          needsReview: true,
        },
        {
          layer: 'ananta-adaptation',
          label: 'Ananta Visual Adaptation',
          text: 'The visitor listens and reaches toward the veena’s acoustic glow to receive the mantra.',
          verified: true,
        },
      ],
      interactionPrompt: 'Listen and reach toward the sound',
      interactionType: 'reach-sound',
      soundCue: 'veena-chime',
    },
    {
      id: 'scene-4-tapasya',
      beatId: 'tapasya',
      order: 4,
      stageName: 'Tapasya',
      devanagariTitle: 'तपस्या',
      environment: 'tapasya-fire',
      subtitle: 'Standing in stillness, his breath quiets until the turning worlds pause.',
      voId: 'dhruva-4-tapasya',
      narration:
        'Month after month, Dhruva’s austerity deepened—from fruits to dry leaves, to water, to air alone. Standing on one leg, he restrained his breath and fixed his mind on Lord Vishnu within his heart, until the breath of the worlds paused.',
      sanskritVerse: 'यस्मिन् धारयमाणेऽसौ ध्रुवेणात्मानमात्मना। लोका नमन्ति भूपास्तद् वायुं संनिरुध्य च॥ (SB 4.8.80)',
      scriptureReference: 'Srimad Bhagavatam 4.8.71–80',
      verified: false,
      sourceLayers: [
        {
          layer: 'primary-source',
          label: 'Srimad Bhagavatam',
          reference: 'Srimad Bhagavatam 4.8.71–80',
          text: 'यस्मिन् धारयमाणेऽसौ ध्रुवेणात्मानमात्मना। लोका नमन्ति भूपास्तद् वायुं संनिरुध्य च॥ (SB 4.8.80)',
          verified: false,
        },
        {
          layer: 'commentary',
          label: 'Traditional Context',
          text: 'In traditional Vaishnava commentary, Dhruva’s tapasya illustrates dridha-sankalpa (unshakeable resolve) directed toward single-pointed bhakti.',
          verified: false,
          needsReview: true,
        },
        {
          layer: 'retelling',
          label: 'Narrative Retelling',
          text: 'Through months of deepening austerity, Dhruva stills his breath and fixes his awareness within until the cosmos itself grows still.',
          verified: false,
          needsReview: true,
        },
        {
          layer: 'ananta-adaptation',
          label: 'Ananta Visual Adaptation',
          text: 'Holding stillness slows the floating particles, hushes the soundscape, and initiates the slow rotation of the stars.',
          verified: true,
        },
      ],
      interactionPrompt: 'Hold to remain still',
      interactionType: 'stay-still',
      soundCue: 'tapasya-drone',
    },
    {
      id: 'scene-5-darshan',
      beatId: 'polestar',
      order: 5,
      stageName: 'The Pole Star',
      devanagariTitle: 'ध्रुवलोकः',
      environment: 'polestar-sky',
      subtitle: 'All constellations turn through the night; one star remains unmoved.',
      voId: 'dhruva-5-polestar',
      narration:
        'Lord Hari appeared before the child and touched his cheek with His conch shell. Beyond any earthly kingdom, Dhruva was granted Dhruva-Loka—the steady pivot of the heavens around which the constellations revolve.',
      sanskritVerse: 'स वै धिया योगपथेन शश्वत् समाहितोऽनन्यतया यतासुः। तस्मिन् दधार रूपं यत् साक्षात् तत् पुरतोऽपश्यत्॥ (SB 4.9.1)',
      scriptureReference: 'Srimad Bhagavatam 4.9.1–26',
      verified: false,
      sourceLayers: [
        {
          layer: 'primary-source',
          label: 'Srimad Bhagavatam',
          reference: 'Srimad Bhagavatam 4.9.1–26',
          text: 'स वै धिया योगपथेन शश्वत् समाहितोऽनन्यतया यतासुः। तस्मिन् दधार रूपं यत् साक्षात् तत् पुरतोऽपश्यत्॥ (SB 4.9.1)',
          verified: false,
        },
        {
          layer: 'commentary',
          label: 'Traditional Context',
          text: 'Dhruva-Loka represents steadfastness—the pole star around which the Saptarishi and celestial spheres turn.',
          verified: false,
          needsReview: true,
        },
        {
          layer: 'retelling',
          label: 'Narrative Retelling',
          text: 'Lord Hari grants Dhruva the unshakeable pole star realm, around which the night sky revolves.',
          verified: false,
          needsReview: true,
        },
        {
          layer: 'ananta-adaptation',
          label: 'Ananta Visual Adaptation',
          text: 'The visitor drags the night vault to watch every constellation turn around the single fixed star before returning to the boat.',
          verified: true,
        },
      ],
      interactionPrompt: 'Drag to turn the sky around the fixed star',
      interactionType: 'rotate-sky',
      soundCue: 'cosmic-harps',
    },
  ],
};
