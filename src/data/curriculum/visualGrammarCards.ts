export type VisualCardTone = 'purple' | 'blue' | 'green' | 'gold'

export interface VisualDiagramToken {
  label?: string
  labelKey?: string
  sublabelKey?: string
  tone: VisualCardTone
}

export interface VisualContrastRow {
  leftBadgeKey: string
  leftText: string
  rightBadgeKey: string
  rightText: string
}

export interface VisualGrammarCard {
  id: string
  badgeKey: string
  titleKey: string
  captionKey: string
  slots?: VisualDiagramToken[]
  rows?: VisualContrastRow[]
}

export const VISUAL_GRAMMAR_CARDS_BY_UNIT: Record<string, VisualGrammarCard[]> = {
  'sec0-unit1': [
    {
      id: 'vg-a0-u1-vowels',
      badgeKey: 'learn.visualGrammar.a0u1Vowels.badge',
      titleKey: 'learn.visualGrammar.a0u1Vowels.title',
      captionKey: 'learn.visualGrammar.a0u1Vowels.caption',
      slots: [
        {
          label: 'Å å',
          sublabelKey: 'learn.visualGrammar.a0u1Vowels.s1Sub',
          tone: 'purple',
        },
        {
          label: 'Ä ä',
          sublabelKey: 'learn.visualGrammar.a0u1Vowels.s2Sub',
          tone: 'blue',
        },
        {
          label: 'Ö ö',
          sublabelKey: 'learn.visualGrammar.a0u1Vowels.s3Sub',
          tone: 'green',
        },
      ],
    },
    {
      id: 'vg-a0-u1-length',
      badgeKey: 'learn.visualGrammar.a0u1Length.badge',
      titleKey: 'learn.visualGrammar.a0u1Length.title',
      captionKey: 'learn.visualGrammar.a0u1Length.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a0u1Length.leftBadge',
          leftText: 'glas · tak · mat · vila',
          rightBadgeKey: 'learn.visualGrammar.a0u1Length.rightBadge',
          rightText: 'glass · tack · matt · villa',
        },
      ],
    },
  ],
  'sec0-unit2': [
    {
      id: 'vg-a0-u2-hard-soft',
      badgeKey: 'learn.visualGrammar.a0u2HardSoft.badge',
      titleKey: 'learn.visualGrammar.a0u2HardSoft.title',
      captionKey: 'learn.visualGrammar.a0u2HardSoft.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a0u2HardSoft.leftBadge',
          leftText: 'kaffe /k/ · gata /g/ · skola /sk/',
          rightBadgeKey: 'learn.visualGrammar.a0u2HardSoft.rightBadge',
          rightText: 'kök /ɕ/ · gärna /j/ · sked /ɧ/',
        },
      ],
    },
    {
      id: 'vg-a0-u2-clusters',
      badgeKey: 'learn.visualGrammar.a0u2Clusters.badge',
      titleKey: 'learn.visualGrammar.a0u2Clusters.title',
      captionKey: 'learn.visualGrammar.a0u2Clusters.caption',
      slots: [
        {
          label: 'sj / skj / stj',
          sublabelKey: 'learn.visualGrammar.a0u2Clusters.s1Sub',
          tone: 'purple',
        },
        {
          label: 'tj / soft k',
          sublabelKey: 'learn.visualGrammar.a0u2Clusters.s2Sub',
          tone: 'blue',
        },
        {
          label: 'lj',
          sublabelKey: 'learn.visualGrammar.a0u2Clusters.s3Sub',
          tone: 'gold',
        },
      ],
    },
  ],
  'sec1-unit1': [
    {
      id: 'vg-a1-u1-v2',
      badgeKey: 'learn.visualGrammar.a1u1V2.badge',
      titleKey: 'learn.visualGrammar.a1u1V2.title',
      captionKey: 'learn.visualGrammar.a1u1V2.caption',
      slots: [
        {
          labelKey: 'learn.visualGrammar.a1u1V2.s1Label',
          label: 'Jag / Idag',
          tone: 'blue',
        },
        {
          labelKey: 'learn.visualGrammar.a1u1V2.s2Label',
          label: 'heter / är',
          tone: 'green',
        },
        {
          labelKey: 'learn.visualGrammar.a1u1V2.s3Label',
          label: 'Erik / glad',
          tone: 'purple',
        },
      ],
    },
    {
      id: 'vg-a1-u1-gender',
      badgeKey: 'learn.visualGrammar.a1u1Gender.badge',
      titleKey: 'learn.visualGrammar.a1u1Gender.title',
      captionKey: 'learn.visualGrammar.a1u1Gender.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u1Gender.leftBadge',
          leftText: 'en hund · en katt · en flicka',
          rightBadgeKey: 'learn.visualGrammar.a1u1Gender.rightBadge',
          rightText: 'ett hus · ett barn · ett namn',
        },
      ],
    },
  ],
  'sec1-unit2': [
    {
      id: 'vg-a1-u2-definite',
      badgeKey: 'learn.visualGrammar.a1u2Definite.badge',
      titleKey: 'learn.visualGrammar.a1u2Definite.title',
      captionKey: 'learn.visualGrammar.a1u2Definite.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u2Definite.leftBadge',
          leftText: 'en ost → osten · en kopp → koppen',
          rightBadgeKey: 'learn.visualGrammar.a1u2Definite.rightBadge',
          rightText: 'ett hus → huset · ett äpple → äpplet',
        },
      ],
    },
    {
      id: 'vg-a1-u2-verbs',
      badgeKey: 'learn.visualGrammar.a1u2Verbs.badge',
      titleKey: 'learn.visualGrammar.a1u2Verbs.title',
      captionKey: 'learn.visualGrammar.a1u2Verbs.caption',
      slots: [
        {
          label: 'jag / du / han / vi / de',
          sublabelKey: 'learn.visualGrammar.a1u2Verbs.s1Sub',
          tone: 'blue',
        },
        {
          label: 'äter · dricker · lagar',
          sublabelKey: 'learn.visualGrammar.a1u2Verbs.s2Sub',
          tone: 'green',
        },
      ],
    },
  ],
  'sec1-unit3': [
    {
      id: 'vg-a1-u3-negation',
      badgeKey: 'learn.visualGrammar.a1u3Negation.badge',
      titleKey: 'learn.visualGrammar.a1u3Negation.title',
      captionKey: 'learn.visualGrammar.a1u3Negation.caption',
      slots: [
        {
          label: '1. Jag',
          sublabelKey: 'learn.visualGrammar.a1u3Negation.s1Sub',
          tone: 'blue',
        },
        {
          label: '2. förstår',
          sublabelKey: 'learn.visualGrammar.a1u3Negation.s2Sub',
          tone: 'green',
        },
        {
          label: '3. inte',
          sublabelKey: 'learn.visualGrammar.a1u3Negation.s3Sub',
          tone: 'gold',
        },
      ],
    },
    {
      id: 'vg-a1-u3-questions',
      badgeKey: 'learn.visualGrammar.a1u3Questions.badge',
      titleKey: 'learn.visualGrammar.a1u3Questions.title',
      captionKey: 'learn.visualGrammar.a1u3Questions.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u3Questions.leftBadge',
          leftText: 'Du förstår svenska.',
          rightBadgeKey: 'learn.visualGrammar.a1u3Questions.rightBadge',
          rightText: 'Förstår du svenska?',
        },
      ],
    },
  ],
  'sec1-unit4': [
    {
      id: 'vg-a1-u4-time-v2',
      badgeKey: 'learn.visualGrammar.a1u4TimeV2.badge',
      titleKey: 'learn.visualGrammar.a1u4TimeV2.title',
      captionKey: 'learn.visualGrammar.a1u4TimeV2.caption',
      slots: [
        {
          label: '1. Imorgon',
          sublabelKey: 'learn.visualGrammar.a1u4TimeV2.s1Sub',
          tone: 'gold',
        },
        {
          label: '2. jobbar',
          sublabelKey: 'learn.visualGrammar.a1u4TimeV2.s2Sub',
          tone: 'green',
        },
        {
          label: '3. jag',
          sublabelKey: 'learn.visualGrammar.a1u4TimeV2.s3Sub',
          tone: 'blue',
        },
      ],
    },
    {
      id: 'vg-a1-u4-wh',
      badgeKey: 'learn.visualGrammar.a1u4Wh.badge',
      titleKey: 'learn.visualGrammar.a1u4Wh.title',
      captionKey: 'learn.visualGrammar.a1u4Wh.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u4Wh.leftBadge',
          leftText: 'Vad heter du? · Var bor du?',
          rightBadgeKey: 'learn.visualGrammar.a1u4Wh.rightBadge',
          rightText: 'När börjar det? · Hur mår du?',
        },
      ],
    },
  ],
  'sec1-unit5': [
    {
      id: 'vg-a1-u5-def',
      badgeKey: 'learn.visualGrammar.a1u5Def.badge',
      titleKey: 'learn.visualGrammar.a1u5Def.title',
      captionKey: 'learn.visualGrammar.a1u5Def.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u5Def.leftBadge',
          leftText: 'nyckel → nyckeln · dator → datorn',
          rightBadgeKey: 'learn.visualGrammar.a1u5Def.rightBadge',
          rightText: 'fönster → fönstret · jobb → jobbet',
        },
      ],
    },
  ],
  'sec1-unit6': [
    {
      id: 'vg-a1-u6-time',
      badgeKey: 'learn.visualGrammar.a1u6Time.badge',
      titleKey: 'learn.visualGrammar.a1u6Time.title',
      captionKey: 'learn.visualGrammar.a1u6Time.caption',
      slots: [
        { label: '06:15', sublabelKey: 'learn.visualGrammar.a1u6Time.s1Sub', tone: 'blue' },
        { label: '06:30', sublabelKey: 'learn.visualGrammar.a1u6Time.s2Sub', tone: 'gold' },
        { label: '06:45', sublabelKey: 'learn.visualGrammar.a1u6Time.s3Sub', tone: 'purple' },
      ],
    },
  ],
  'sec1-unit7': [
    {
      id: 'vg-a1-u7-modals',
      badgeKey: 'learn.visualGrammar.a1u7Modals.badge',
      titleKey: 'learn.visualGrammar.a1u7Modals.title',
      captionKey: 'learn.visualGrammar.a1u7Modals.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u7Modals.leftBadge',
          leftText: 'ska · måste · vill · kan',
          rightBadgeKey: 'learn.visualGrammar.a1u7Modals.rightBadge',
          rightText: 'Jag ska beställa kaffe.',
        },
      ],
    },
  ],
  'sec1-unit8': [
    {
      id: 'vg-a1-u8-freq',
      badgeKey: 'learn.visualGrammar.a1u8Freq.badge',
      titleKey: 'learn.visualGrammar.a1u8Freq.title',
      captionKey: 'learn.visualGrammar.a1u8Freq.caption',
      slots: [
        { label: 'Jag', sublabelKey: 'learn.visualGrammar.a1u8Freq.s1Sub', tone: 'blue' },
        { label: 'brukar', sublabelKey: 'learn.visualGrammar.a1u8Freq.s2Sub', tone: 'green' },
        { label: 'ofta', sublabelKey: 'learn.visualGrammar.a1u8Freq.s3Sub', tone: 'gold' },
      ],
    },
  ],
  'sec1-unit9': [
    {
      id: 'vg-a1-u9-past',
      badgeKey: 'learn.visualGrammar.a1u9Past.badge',
      titleKey: 'learn.visualGrammar.a1u9Past.title',
      captionKey: 'learn.visualGrammar.a1u9Past.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u9Past.leftBadge',
          leftText: 'i går · i måndags · i somras',
          rightBadgeKey: 'learn.visualGrammar.a1u9Past.rightBadge',
          rightText: 'flyttade · började · föddes',
        },
      ],
    },
  ],
  'sec1-unit10': [
    {
      id: 'vg-a1-u10-neg',
      badgeKey: 'learn.visualGrammar.a1u10Neg.badge',
      titleKey: 'learn.visualGrammar.a1u10Neg.title',
      captionKey: 'learn.visualGrammar.a1u10Neg.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u10Neg.leftBadge',
          leftText: 'Jag har ingen jacka.',
          rightBadgeKey: 'learn.visualGrammar.a1u10Neg.rightBadge',
          rightText: 'Jag vill inte köpa någon jacka.',
        },
      ],
    },
  ],
  'sec1-unit11': [
    {
      id: 'vg-a1-u11-perf',
      badgeKey: 'learn.visualGrammar.a1u11Perf.badge',
      titleKey: 'learn.visualGrammar.a1u11Perf.title',
      captionKey: 'learn.visualGrammar.a1u11Perf.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u11Perf.leftBadge',
          leftText: 'Jag har bokat ett hotell.',
          rightBadgeKey: 'learn.visualGrammar.a1u11Perf.rightBadge',
          rightText: 'Jag bokade resan i går.',
        },
      ],
    },
  ],
  'sec1-unit12': [
    {
      id: 'vg-a1-u12-part',
      badgeKey: 'learn.visualGrammar.a1u12Part.badge',
      titleKey: 'learn.visualGrammar.a1u12Part.title',
      captionKey: 'learn.visualGrammar.a1u12Part.caption',
      slots: [
        { label: 'checkar', sublabelKey: 'learn.visualGrammar.a1u12Part.s1Sub', tone: 'green' },
        { label: 'in', sublabelKey: 'learn.visualGrammar.a1u12Part.s2Sub', tone: 'purple' },
        { label: 'väskan', sublabelKey: 'learn.visualGrammar.a1u12Part.s3Sub', tone: 'blue' },
      ],
    },
  ],
  'sec1-unit13': [
    {
      id: 'vg-a1-u13-synth',
      badgeKey: 'learn.visualGrammar.a1u13Synth.badge',
      titleKey: 'learn.visualGrammar.a1u13Synth.title',
      captionKey: 'learn.visualGrammar.a1u13Synth.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a1u13Synth.leftBadge',
          leftText: 'utveckla · utvecklar · utvecklade · utvecklat',
          rightBadgeKey: 'learn.visualGrammar.a1u13Synth.rightBadge',
          rightText: 'hjälp · hjälper · hjälpte · hjälpt',
        },
      ],
    },
  ],
  'sec2-unit1': [
    {
      id: 'vg-a2-u1-heller',
      badgeKey: 'learn.visualGrammar.a2u1Heller.badge',
      titleKey: 'learn.visualGrammar.a2u1Heller.title',
      captionKey: 'learn.visualGrammar.a2u1Heller.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a2u1Heller.leftBadge',
          leftText: 'Jag gillar kaffe. — Jag också!',
          rightBadgeKey: 'learn.visualGrammar.a2u1Heller.rightBadge',
          rightText: 'Jag gillar inte te. — Inte jag heller!',
        },
      ],
    },
  ],
  'sec2-unit2': [
    {
      id: 'vg-a2-u2-biff',
      badgeKey: 'learn.visualGrammar.a2u2Biff.badge',
      titleKey: 'learn.visualGrammar.a2u2Biff.title',
      captionKey: 'learn.visualGrammar.a2u2Biff.caption',
      slots: [
        {
          label: '1. att / om / när',
          sublabelKey: 'learn.visualGrammar.a2u2Biff.s1Sub',
          tone: 'purple',
        },
        {
          label: '2. hon / det',
          sublabelKey: 'learn.visualGrammar.a2u2Biff.s2Sub',
          tone: 'blue',
        },
        {
          label: '3. inte + kommer',
          sublabelKey: 'learn.visualGrammar.a2u2Biff.s3Sub',
          tone: 'gold',
        },
      ],
    },
    {
      id: 'vg-a2-u2-tro-tycka',
      badgeKey: 'learn.visualGrammar.a2u2TroTycka.badge',
      titleKey: 'learn.visualGrammar.a2u2TroTycka.title',
      captionKey: 'learn.visualGrammar.a2u2TroTycka.caption',
      slots: [
        {
          label: 'tro',
          sublabelKey: 'learn.visualGrammar.a2u2TroTycka.s1Sub',
          tone: 'blue',
        },
        {
          label: 'tycka',
          sublabelKey: 'learn.visualGrammar.a2u2TroTycka.s2Sub',
          tone: 'green',
        },
        {
          label: 'tänka',
          sublabelKey: 'learn.visualGrammar.a2u2TroTycka.s3Sub',
          tone: 'purple',
        },
      ],
    },
  ],
  'sec2-unit3': [
    {
      id: 'vg-a2-u3-triplets',
      badgeKey: 'learn.visualGrammar.a2u3Triplets.badge',
      titleKey: 'learn.visualGrammar.a2u3Triplets.title',
      captionKey: 'learn.visualGrammar.a2u3Triplets.caption',
      slots: [
        {
          label: 'här · inne · ute',
          sublabelKey: 'learn.visualGrammar.a2u3Triplets.s1Sub',
          tone: 'green',
        },
        {
          label: 'hit · in · ut',
          sublabelKey: 'learn.visualGrammar.a2u3Triplets.s2Sub',
          tone: 'blue',
        },
        {
          label: 'härifrån · inifrån',
          sublabelKey: 'learn.visualGrammar.a2u3Triplets.s3Sub',
          tone: 'purple',
        },
      ],
    },
    {
      id: 'vg-a2-u3-bisats-v2',
      badgeKey: 'learn.visualGrammar.a2u3BisatsV2.badge',
      titleKey: 'learn.visualGrammar.a2u3BisatsV2.title',
      captionKey: 'learn.visualGrammar.a2u3BisatsV2.caption',
      slots: [
        {
          label: '1. När jag får tid',
          sublabelKey: 'learn.visualGrammar.a2u3BisatsV2.s1Sub',
          tone: 'gold',
        },
        {
          label: '2. söker',
          sublabelKey: 'learn.visualGrammar.a2u3BisatsV2.s2Sub',
          tone: 'green',
        },
        {
          label: '3. jag jobbet',
          sublabelKey: 'learn.visualGrammar.a2u3BisatsV2.s3Sub',
          tone: 'blue',
        },
      ],
    },
  ],
  'sec2-unit4': [
    {
      id: 'vg-a2-u4-indirect',
      badgeKey: 'learn.visualGrammar.a2u4Indirect.badge',
      titleKey: 'learn.visualGrammar.a2u4Indirect.title',
      captionKey: 'learn.visualGrammar.a2u4Indirect.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a2u4Indirect.leftBadge',
          leftText: 'Var bor hon? / Kommer han?',
          rightBadgeKey: 'learn.visualGrammar.a2u4Indirect.rightBadge',
          rightText: 'Jag undrar var hon bor / om han kommer.',
        },
      ],
    },
  ],
  'sec2-unit5': [
    {
      id: 'vg-a2-u5-sin',
      badgeKey: 'learn.visualGrammar.a2u5Sin.badge',
      titleKey: 'learn.visualGrammar.a2u5Sin.title',
      captionKey: 'learn.visualGrammar.a2u5Sin.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a2u5Sin.leftBadge',
          leftText: 'Hon tar sin väska (egen)',
          rightBadgeKey: 'learn.visualGrammar.a2u5Sin.rightBadge',
          rightText: 'Hon tar hennes väska (någon annans)',
        },
      ],
    },
  ],
  'sec2-unit6': [
    {
      id: 'vg-a2-u6-future',
      badgeKey: 'learn.visualGrammar.a2u6Future.badge',
      titleKey: 'learn.visualGrammar.a2u6Future.title',
      captionKey: 'learn.visualGrammar.a2u6Future.caption',
      slots: [
        {
          label: 'ska + inf',
          sublabelKey: 'learn.visualGrammar.a2u6Future.s1Sub',
          tone: 'green',
        },
        {
          label: 'kommer att + inf',
          sublabelKey: 'learn.visualGrammar.a2u6Future.s2Sub',
          tone: 'blue',
        },
        {
          label: 'presens + imorgon',
          sublabelKey: 'learn.visualGrammar.a2u6Future.s3Sub',
          tone: 'gold',
        },
      ],
    },
  ],
  'sec2-unit7': [
    {
      id: 'vg-a2-u7-posture',
      badgeKey: 'learn.visualGrammar.a2u7Posture.badge',
      titleKey: 'learn.visualGrammar.a2u7Posture.title',
      captionKey: 'learn.visualGrammar.a2u7Posture.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a2u7Posture.leftBadge',
          leftText: 'står · ligger · sitter · hänger',
          rightBadgeKey: 'learn.visualGrammar.a2u7Posture.rightBadge',
          rightText: 'ställer · lägger · sätter · hänger',
        },
      ],
    },
  ],
  'sec2-unit8': [
    {
      id: 'vg-a2-u8-double-def',
      badgeKey: 'learn.visualGrammar.a2u8DoubleDef.badge',
      titleKey: 'learn.visualGrammar.a2u8DoubleDef.title',
      captionKey: 'learn.visualGrammar.a2u8DoubleDef.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a2u8DoubleDef.leftBadge',
          leftText: 'den röda bilen · det stora huset',
          rightBadgeKey: 'learn.visualGrammar.a2u8DoubleDef.rightBadge',
          rightText: 'min röda bil · mitt stora hus',
        },
      ],
    },
  ],
  'sec2-unit9': [
    {
      id: 'vg-a2-u9-kortsvar',
      badgeKey: 'learn.visualGrammar.a2u9Kortsvar.badge',
      titleKey: 'learn.visualGrammar.a2u9Kortsvar.title',
      captionKey: 'learn.visualGrammar.a2u9Kortsvar.caption',
      rows: [
        {
          leftBadgeKey: 'learn.visualGrammar.a2u9Kortsvar.leftBadge',
          leftText: 'Ja, det gör jag · Nej, det har jag inte',
          rightBadgeKey: 'learn.visualGrammar.a2u9Kortsvar.rightBadge',
          rightText: 'Jo, det kan jag! (mot negativ fråga)',
        },
      ],
    },
  ],
  'sec2-unit10': [
    {
      id: 'vg-a2-u10-synth',
      badgeKey: 'learn.visualGrammar.a2u10Synth.badge',
      titleKey: 'learn.visualGrammar.a2u10Synth.title',
      captionKey: 'learn.visualGrammar.a2u10Synth.caption',
      slots: [
        {
          label: 'Fundament + V2',
          sublabelKey: 'learn.visualGrammar.a2u10Synth.s1Sub',
          tone: 'blue',
        },
        {
          label: 'BIFF + Bisats',
          sublabelKey: 'learn.visualGrammar.a2u10Synth.s2Sub',
          tone: 'gold',
        },
        {
          label: 'sin/sitt + Kortsvar',
          sublabelKey: 'learn.visualGrammar.a2u10Synth.s3Sub',
          tone: 'purple',
        },
      ],
    },
  ],
}
