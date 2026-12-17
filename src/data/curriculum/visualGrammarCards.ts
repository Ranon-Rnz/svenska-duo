export type VisualCardTone = 'purple' | 'blue' | 'green' | 'gold'

export interface VisualDiagramToken {
  label: string
  sublabel?: string
  tone: VisualCardTone
}

export interface VisualContrastRow {
  leftBadge: string
  leftText: string
  rightBadge: string
  rightText: string
}

export interface VisualGrammarCard {
  id: string
  badge: string
  title: string
  caption: string
  slots?: VisualDiagramToken[]
  rows?: VisualContrastRow[]
}

export const VISUAL_GRAMMAR_CARDS_BY_UNIT: Record<string, VisualGrammarCard[]> = {
  'sec0-unit1': [
    {
      id: 'vg-a0-u1-vowels',
      badge: 'Extra Letters',
      title: 'Å, Ä & Ö Are Unique Letters',
      caption: 'They sit at the very end of the Swedish alphabet (A–Z, Å, Ä, Ö).',
      slots: [
        { label: 'Å å', sublabel: 'like "law" (åka)', tone: 'purple' },
        { label: 'Ä ä', sublabel: 'like "air" (älg)', tone: 'blue' },
        { label: 'Ö ö', sublabel: 'like "fur" (öga)', tone: 'green' },
      ],
    },
    {
      id: 'vg-a0-u1-length',
      badge: 'Vowel Length',
      title: '1 Consonant = Long · 2 Consonants = Short',
      caption: 'Stressed syllables always balance vowel length vs consonant length:',
      rows: [
        {
          leftBadge: 'LONG',
          leftText: 'glas · tak · mat · vila',
          rightBadge: 'SHORT',
          rightText: 'glass · tack · matt · villa',
        },
      ],
    },
  ],
  'sec0-unit2': [
    {
      id: 'vg-a0-u2-hard-soft',
      badge: 'Sound Switch',
      title: 'Hard vs Soft Vowels Control K, G, SK',
      caption: 'Look at the vowel right after k, g, or sk:',
      rows: [
        {
          leftBadge: 'HARD (a,o,u,å)',
          leftText: 'kaffe /k/ · gata /g/ · skola /sk/',
          rightBadge: 'SOFT (e,i,y,ä,ö)',
          rightText: 'kök /ɕ/ · gärna /j/ · sked /ɧ/',
        },
      ],
    },
    {
      id: 'vg-a0-u2-clusters',
      badge: 'Clusters',
      title: 'One Smooth Sound Per Cluster',
      caption: 'Swedish blends these letter pairs into single sounds:',
      slots: [
        { label: 'sj / skj / stj', sublabel: 'airy /ɧ/ (sju, skjorta)', tone: 'purple' },
        { label: 'tj / soft k', sublabel: 'crisp /ɕ/ (tjugo, kök)', tone: 'blue' },
        { label: 'lj', sublabel: 'silent l → /j/ (ljus)', tone: 'gold' },
      ],
    },
  ],
  'sec1-unit1': [
    {
      id: 'vg-a1-u1-v2',
      badge: 'V2 Rule',
      title: 'The Verb Always Takes Slot #2',
      caption: 'In Swedish statements, the conjugated verb is locked in position 2:',
      slots: [
        { label: '1. Topic / Subject', sublabel: 'Jag / Idag', tone: 'blue' },
        { label: '2. VERB', sublabel: 'heter / är', tone: 'green' },
        { label: '3. Subject / Rest', sublabel: 'Erik / glad', tone: 'purple' },
      ],
    },
    {
      id: 'vg-a1-u1-gender',
      badge: 'Nouns',
      title: 'Two Genders: En (~75%) vs Ett (~25%)',
      caption: 'Always learn each noun together with its article:',
      rows: [
        {
          leftBadge: 'EN (75%)',
          leftText: 'en hund · en katt · en flicka',
          rightBadge: 'ETT (25%)',
          rightText: 'ett hus · ett barn · ett namn',
        },
      ],
    },
  ],
  'sec1-unit2': [
    {
      id: 'vg-a1-u2-definite',
      badge: 'Glued "The"',
      title: 'Glue -en or -et to the End for "The"',
      caption: 'Swedish attaches "the" directly onto the noun instead of placing a word before it:',
      rows: [
        {
          leftBadge: 'EN → -en/-n',
          leftText: 'en ost → osten · en kopp → koppen',
          rightBadge: 'ETT → -et/-t',
          rightText: 'ett hus → huset · ett äpple → äpplet',
        },
      ],
    },
    {
      id: 'vg-a1-u2-verbs',
      badge: 'Easy Verbs',
      title: 'One Verb Form Fits Every Person',
      caption: 'No conjugation endings for I / you / we / they:',
      slots: [
        { label: 'jag / du / han / vi / de', sublabel: 'all use the same verb!', tone: 'blue' },
        { label: 'äter · dricker · lagar', sublabel: 'eat · drink · cook', tone: 'green' },
      ],
    },
  ],
  'sec1-unit3': [
    {
      id: 'vg-a1-u3-negation',
      badge: 'Negation',
      title: 'Put "inte" Right After the Verb',
      caption: 'Main clauses place inte ("not") immediately after the #2 verb:',
      slots: [
        { label: '1. Jag', sublabel: 'Subject', tone: 'blue' },
        { label: '2. förstår', sublabel: 'Verb #2', tone: 'green' },
        { label: '3. inte', sublabel: 'Negation', tone: 'gold' },
      ],
    },
    {
      id: 'vg-a1-u3-questions',
      badge: 'Questions',
      title: 'Flip Verb & Subject for Yes/No Questions',
      caption: 'No helper word like "do" is needed — just put the verb first:',
      rows: [
        {
          leftBadge: 'STATEMENT',
          leftText: 'Du förstår svenska.',
          rightBadge: 'QUESTION',
          rightText: 'Förstår du svenska?',
        },
      ],
    },
  ],
  'sec1-unit4': [
    {
      id: 'vg-a1-u4-time-v2',
      badge: 'Time + V2',
      title: 'Time First? Verb Still Stays #2!',
      caption: 'Starting with a time word pushes the subject to slot #3:',
      slots: [
        { label: '1. Imorgon', sublabel: 'Time (Slot 1)', tone: 'gold' },
        { label: '2. jobbar', sublabel: 'Verb (Slot 2)', tone: 'green' },
        { label: '3. jag', sublabel: 'Subject (Slot 3)', tone: 'blue' },
      ],
    },
    {
      id: 'vg-a1-u4-wh',
      badge: 'Questions',
      title: 'Question Words Keep Verb #2',
      caption: 'Question words (Vad, Var, När, Vem, Hur) fill Slot 1 before the verb:',
      rows: [
        {
          leftBadge: 'SLOT 1 + 2',
          leftText: 'Vad heter du? · Var bor du?',
          rightBadge: 'SLOT 1 + 2',
          rightText: 'När börjar det? · Hur mår du?',
        },
      ],
    },
  ],
}
